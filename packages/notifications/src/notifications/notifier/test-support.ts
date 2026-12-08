import { notificationDelivery } from "@nightshift/db/schema";
import { migratedDb } from "@nightshift/db/testing";
import type { LandedFact } from "@nightshift/engine";
import { INBOX_KEEP_MS } from "@nightshift/engine";
import type { GateUrgency } from "@nightshift/flows";
import { instant, instantOrNull } from "@nightshift/time";
import { sql } from "drizzle-orm";
import { drizzleDeliveryLog } from "./adapters/out/drizzle-delivery-log";
import {
	inMemoryAudience,
	inMemoryInApp,
	inMemoryMayAnswer,
	inMemoryPersonSettings,
	inMemoryPushes,
	inMemoryPushTargets,
	inMemoryRunEvents,
	inMemorySendsFor,
	inMemorySpaceList,
} from "./adapters/out/in-memory-neighbours";
import { catchUpNotices } from "./application/catch-up-notices";
import { closeNotice } from "./application/close-notice";
import { endDeviceWaits } from "./application/end-device-waits";
import { endQuietHours } from "./application/end-quiet-hours";
import { pruneDeliveries } from "./application/prune-deliveries";
import { runChecks } from "./application/run-checks";
import { sendHeldPushes } from "./application/send-held-pushes";
import { tellLandedFacts } from "./application/tell-landed-facts";
import { tellMissedSchedule } from "./application/tell-missed-schedule";
import { tellPeople } from "./application/tell-people";
import { tellRunChanged } from "./application/tell-run-changed";
import type { OpenGateRef } from "./domain/gate-tracker";
import { createGateTracker } from "./domain/gate-tracker";
import {
	createBundles,
	createPruneClock,
	createSendLanes,
} from "./domain/notifier-state";
import { createWaitTracker } from "./domain/wait-tracker";

async function deliveries() {
	const db = await migratedDb();
	const rows = async () =>
		(await db.select().from(notificationDelivery).orderBy(sql`rowid`)).map(
			(row) => ({
				...row,
				sentTo: JSON.parse(row.sentTo) as string[],
				heldFor: JSON.parse(row.heldFor) as string[],
				dueAt: instantOrNull(row.dueAt),
				createdAt: instant(row.createdAt),
				sentAt: instantOrNull(row.sentAt),
				withdrawnAt: instantOrNull(row.withdrawnAt),
			}),
		);
	return {
		...drizzleDeliveryLog(db),
		rows,
		entry: async (personId: string, key: string) =>
			(await rows()).find((r) => r.personId === personId && r.key === key),
	};
}

async function notifierPorts() {
	const members: Record<string, string[]> = {
		"space-1": ["ada", "bob"],
		"space-2": ["cy"],
	};
	const events = inMemoryRunEvents();
	const sendsFor = inMemorySendsFor();
	sendsFor.senders.add("space-1").add("space-2");
	const mayAnswer = inMemoryMayAnswer();
	mayAnswer.answerers.add("space-1:ada").add("space-2:cy");
	const ports = {
		time: 0,
		now: (): number => ports.time,
		members,
		events,
		audience: inMemoryAudience(members),
		spaces: inMemorySpaceList(members),
		mayAnswer,
		sendsFor,
		settings: inMemoryPersonSettings(),
		targets: inMemoryPushTargets(),
		inApp: inMemoryInApp(),
		pushes: inMemoryPushes(),
		deliveries: await deliveries(),
		gates: createGateTracker(
			(spaceId: string): Promise<OpenGateRef[]> =>
				ports.events.openGates(spaceId),
		),
		waits: createWaitTracker(),
		bundles: createBundles(),
		pruning: createPruneClock(),
		inboxKeepMs: INBOX_KEEP_MS,
		errors: [] as string[],
		onError: (message: string): void => {
			ports.errors.push(message);
		},
		lanes: createSendLanes((message: string) => ports.errors.push(message)),
	};
	return ports;
}

type NotifierPorts = Awaited<ReturnType<typeof notifierPorts>>;

type What<F = LandedFact> = F extends unknown
	? Omit<F, "spaceId" | "runId" | "seq" | "changes"> & {
			changes?: LandedFact["changes"];
		}
	: never;

export async function notifier(overrides: Partial<NotifierPorts> = {}) {
	const ports = Object.assign(await notifierPorts(), overrides);
	const tell = tellPeople(ports);
	const close = closeNotice(ports);
	const endWaits = endDeviceWaits({ ...ports, close });
	const sendHeld = sendHeldPushes(ports);
	const endQuiet = endQuietHours(ports);
	const prune = pruneDeliveries(ports);
	const tellLanded = tellLandedFacts({ ...ports, tell, close });
	let seq = 0;

	function landed(runId: string, what: What, spaceId = "space-1"): LandedFact {
		seq += 1;
		return { spaceId, runId, seq, changes: "status", ...what } as LandedFact;
	}

	const settled =
		<A extends unknown[]>(job: (...args: A) => Promise<void>) =>
		async (...args: A): Promise<void> => {
			await job(...args);
			await ports.lanes.idle();
		};
	const tellLandedSettled = settled(tellLanded);

	return {
		ports,
		tell: settled(tell),
		close: settled(close),
		catchUp: settled(catchUpNotices({ ...ports, tell, close })),
		tellLanded: tellLandedSettled,
		tellMissed: settled(tellMissedSchedule({ ...ports, tell })),
		runChanged: settled(tellRunChanged({ ...ports, close })),
		endWaits: settled(endWaits),
		sendHeld: settled(sendHeld),
		endQuiet: settled(endQuiet),
		prune,
		checks: settled(
			runChecks({ now: ports.now, endWaits, sendHeld, endQuiet, prune }),
		),
		landed,
		seq: () => seq,
		async openGate(
			runId: string,
			stepId: string,
			spaceId = "space-1",
			{
				urgency = "now",
				...facts
			}: Omit<OpenGateRef, "runId" | "stepId"> & {
				urgency?: GateUrgency | null;
			} = {},
		) {
			ports.events.setOpen(spaceId, [
				...(await ports.events.openGates(spaceId)),
				{ runId, stepId, ...facts },
			]);
			await tellLandedSettled([
				landed(
					runId,
					{ kind: "gate-opened", stepId, ...(urgency ? { urgency } : {}) },
					spaceId,
				),
			]);
		},
		async answerGate(runId: string, stepId: string, spaceId = "space-1") {
			ports.events.setOpen(
				spaceId,
				(await ports.events.openGates(spaceId)).filter(
					(g) => !(g.runId === runId && g.stepId === stepId),
				),
			);
			await tellLandedSettled([
				landed(runId, { kind: "step-ended", stepId }, spaceId),
			]);
		},
		async endRun(
			runId: string,
			status: Extract<LandedFact, { kind: "run-ended" }>["status"],
		) {
			await tellLandedSettled([landed(runId, { kind: "run-ended", status })]);
		},
	};
}
