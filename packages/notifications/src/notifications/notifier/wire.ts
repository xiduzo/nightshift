import type { Database } from "@nightshift/db";
import { INBOX_KEEP_MS } from "@nightshift/engine";
import { now as timeNow } from "@nightshift/time";
import {
	listenToRunEvents,
	type RunEventFeed,
} from "./adapters/in/run-event-listener";
import { startTicker } from "./adapters/in/ticker";
import { drizzleDeliveryLog } from "./adapters/out/drizzle-delivery-log";
import { catchUpNotices } from "./application/catch-up-notices";
import { closeNotice } from "./application/close-notice";
import { endDeviceWaits } from "./application/end-device-waits";
import { endQuietHours } from "./application/end-quiet-hours";
import type {
	Audience,
	InApp,
	MayAnswer,
	PersonSettings,
	Pushes,
	PushTargets,
	RunEvents,
	SendsFor,
	SpaceList,
} from "./application/ports";
import { pruneDeliveries } from "./application/prune-deliveries";
import { runChecks } from "./application/run-checks";
import { sendHeldPushes } from "./application/send-held-pushes";
import { tellLandedFacts } from "./application/tell-landed-facts";
import { tellMissedSchedule } from "./application/tell-missed-schedule";
import { tellPeople } from "./application/tell-people";
import { tellRunChanged } from "./application/tell-run-changed";
import { createGateTracker } from "./domain/gate-tracker";
import {
	createBundles,
	createPruneClock,
	createSendLanes,
	createSerialQueue,
	DEFAULT_TICK_MS,
	type SendLanes,
} from "./domain/notifier-state";
import { createWaitTracker } from "./domain/wait-tracker";

export type RunEventSource = RunEvents & RunEventFeed;

export type NotifierWiring = {
	db: Database;
	events: RunEventSource;
	audience: Audience;
	spaces: SpaceList;
	mayAnswer: MayAnswer;
	sendsFor: SendsFor;
	settings: PersonSettings;
	targets: PushTargets;
	inApp: InApp;
	pushes: Pushes;
	now?: () => number;
	tickMs?: number;
	onError?: (message: string, error: unknown) => void;
};

export type Notifier = {
	start(): Promise<void>;
	stop(): void;
	tick(): Promise<void>;
	commandsChanged(spaceId: string, runId: string): Promise<void>;
	idle(): Promise<void>;
};

export function wireNotifier(wiring: NotifierWiring): Notifier {
	const now = wiring.now ?? timeNow;
	const onError =
		wiring.onError ??
		((message: string, error: unknown) =>
			console.error(`[notifications] ${message}`, error));
	const lanes = createSendLanes(onError);
	const work = notifierWork(wiring, lanes, now, onError);
	const queue = createSerialQueue(onError);
	const enqueue = queue.enqueue;
	let stopped = false;
	let unsubscribe: (() => void) | null = null;
	let stopTicker: (() => void) | null = null;

	return {
		start() {
			stopped = false;
			const ready = enqueue("The open Gates were not read.", work.catchUp);
			unsubscribe = listenToRunEvents(wiring.events, {
				stopped: () => stopped,
				landed: (facts) =>
					void enqueue("A run event was not handled.", () =>
						work.tellLanded(facts),
					),
				missed: (missed) =>
					void enqueue("A missed schedule was not told.", () =>
						work.tellMissed(missed),
					),
			});
			stopTicker = startTicker({
				everyMs: wiring.tickMs ?? DEFAULT_TICK_MS,
				stopped: () => stopped,
				tick: () => void enqueue("Held pushes were not sent.", work.checks),
			});
			return ready;
		},
		stop() {
			stopped = true;
			unsubscribe?.();
			unsubscribe = null;
			stopTicker?.();
			stopTicker = null;
		},
		tick: () => enqueue("Held pushes were not sent.", work.checks),
		commandsChanged: (spaceId, runId) =>
			stopped
				? Promise.resolve()
				: enqueue("The Gates of a run were not read again.", () =>
						work.runChanged({ spaceId, runId }),
					),
		idle: async () => {
			await queue.idle();
			await lanes.idle();
		},
	};
}

function notifierWork(
	wiring: NotifierWiring,
	lanes: SendLanes,
	now: () => number,
	onError: (message: string, error: unknown) => void,
) {
	const gates = createGateTracker((spaceId) =>
		wiring.events.openGates(spaceId),
	);
	const waits = createWaitTracker();
	const bundles = createBundles();
	const pruning = createPruneClock();
	const deliveries = drizzleDeliveryLog(wiring.db);
	const { audience, spaces, mayAnswer, sendsFor, targets, inApp, settings } =
		wiring;
	const { pushes, events } = wiring;

	const shared = {
		lanes,
		pushes,
		targets,
		gates,
		mayAnswer,
		now,
		onError,
	};
	const tell = tellPeople({
		...shared,
		sendsFor,
		audience,
		settings,
		inApp,
		deliveries,
	});
	const close = closeNotice({
		...shared,
		audience,
		inApp,
		deliveries,
		bundles,
	});
	return {
		catchUp: catchUpNotices({
			spaces,
			gates,
			waits,
			deliveries,
			events,
			tell,
			close,
		}),
		tellLanded: tellLandedFacts({
			gates,
			waits,
			events,
			audience,
			inApp,
			now,
			tell,
			close,
		}),
		tellMissed: tellMissedSchedule({ now, tell }),
		runChanged: tellRunChanged({ gates, close }),
		checks: runChecks({
			now,
			endWaits: endDeviceWaits({ waits, close }),
			sendHeld: sendHeldPushes({ ...shared, deliveries, inApp, settings }),
			endQuiet: endQuietHours({ ...shared, deliveries, settings, bundles }),
			prune: pruneDeliveries({
				pruning,
				deliveries,
				inboxKeepMs: INBOX_KEEP_MS,
			}),
		}),
	};
}
