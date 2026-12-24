import { randomUUID } from "node:crypto";
import type { Database } from "@nightshift/db";
import { idleTimer } from "@nightshift/time";
import type { Access } from "../../access";
import {
	type DeviceDirectory,
	NIGHT_SHIFT,
	type Relay,
	type StartRunInput,
} from "../../contract";
import type { RunLog } from "../../log";
import type { Projects } from "../../projects";
import {
	createHeldStartTicker,
	HELD_START_TICK_MS,
	type HeldStartTicker,
} from "./adapters/in/held-start-ticker";
import { drizzleHeldStartLog } from "./adapters/out/drizzle-held-start-log";
import { relayHostHolds } from "./adapters/out/relay-host-holds";
import { cancelHeldStart } from "./application/cancel-held-start";
import { holdScheduledStart } from "./application/hold-scheduled-start";
import { holdStart } from "./application/hold-start";
import { listHeldStarts } from "./application/list-held-starts";
import { moveHeldStarts } from "./application/move-held-starts";
import type {
	HoldPlace,
	RunStarts,
	ScheduledStarts,
	StartHours,
} from "./application/ports";
import { previewHeldStart } from "./application/preview-held-start";
import { releaseHeldStarts } from "./application/release-held-starts";
import { startHeldNow } from "./application/start-held-now";
import {
	type HeldTrigger,
	type ScheduleHeldStart,
	scheduleHeldStarts,
} from "./domain/held-start";

export type HeldStartsDeps = {
	db: Database;
	log: Pick<RunLog, "append">;
	openSpace: Access["openSpace"];
	hours: StartHours;
	runs: RunStarts;
	scheduled: ScheduledStarts;
	place: HoldPlace;
	directory: Pick<DeviceDirectory, "hostedElsewhere">;
	relay?: Pick<Relay, "heldStarts" | "startHeldNow" | "cancelHeld">;
	projects: Pick<Projects, "find">;
	now(): number;
};

export type ScheduleHolds = {
	hold(
		input: StartRunInput,
		trigger: HeldTrigger,
		waitMinutes: number,
	): Promise<{ runId: string } | { holdId: string }>;
	holds(projectId: string): Promise<ScheduleHeldStart[]>;
	cancelHold(projectId: string, holdId: string): Promise<void>;
};

export type HeldStarts = {
	hold: ReturnType<typeof holdStart>;
	holdScheduled: ReturnType<typeof holdScheduledStart>;
	list: ReturnType<typeof listHeldStarts>;
	preview: ReturnType<typeof previewHeldStart>;
	startNow: ReturnType<typeof startHeldNow>;
	cancel: ReturnType<typeof cancelHeldStart>;
	ticker: HeldStartTicker;
	schedules: ScheduleHolds;
};

export function wireHeld(deps: HeldStartsDeps): HeldStarts {
	const ports = {
		...deps,
		log: drizzleHeldStartLog({ db: deps.db, log: deps.log }),
		host: relayHostHolds(deps),
		newId: () => randomUUID(),
	};
	const holdScheduled = holdScheduledStart(ports);
	const list = listHeldStarts(ports);
	const cancel = cancelHeldStart(ports);
	const spaceOf = async (projectId: string) =>
		(await deps.projects.find(projectId)).spaceId;
	return {
		hold: holdStart(ports),
		holdScheduled,
		list,
		preview: previewHeldStart(ports),
		startNow: startHeldNow(ports),
		cancel,
		ticker: createHeldStartTicker({
			tickMs: HELD_START_TICK_MS,
			clock: deps.now,
			timer: idleTimer,
			move: moveHeldStarts(ports),
			release: releaseHeldStarts(ports),
		}),
		schedules: {
			hold: async (input, trigger, waitMinutes) =>
				holdScheduled({
					spaceId: await spaceOf(input.projectId),
					input,
					trigger,
					waitMinutes,
				}),
			holds: async (projectId) =>
				scheduleHeldStarts(
					await list(NIGHT_SHIFT, {
						spaceId: await spaceOf(projectId),
						projectId,
					}),
				),
			cancelHold: async (projectId, holdId) =>
				cancel(NIGHT_SHIFT, { spaceId: await spaceOf(projectId), holdId }),
		},
	};
}
