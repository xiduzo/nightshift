import type { Actor, StartRunInput } from "../../../contract";
import type { RunSummary } from "../../../read";
import type {
	HeldStart,
	HeldStartEnded,
	HeldStartView,
	HeldTrigger,
} from "../domain/held-start";

export type HeldStartLog = {
	open(): Promise<HeldStart[]>;
	held(start: HeldStart): Promise<void>;
	ended(end: HeldStartEnded & { projectId: string }): Promise<void>;
};

/** @filledBy engine/wire */
export type StartHours = {
	pick(
		from: number,
		until: number,
	): Promise<{ at: number; share: number; now: boolean } | null>;
	hours(
		from: number,
		until: number,
	): Promise<{ at: number; share: number; cleaner: boolean }[]>;
};

/** @filledBy engine/wire */
export type RunStarts = {
	start(
		actor: Actor,
		request: StartRunInput & { spaceId: string },
	): Promise<RunSummary>;
};

/** @filledBy engine/wire */
export type HoldPlace = {
	walkerId(): Promise<string>;
};

/** @filledBy engine/wire */
export type ScheduledStarts = {
	start(input: StartRunInput, trigger: HeldTrigger): Promise<RunSummary>;
};

/** @filledBy engine/wire */
export type HostHolds = {
	hostedElsewhere(spaceId: string): Promise<boolean>;
	list(input: {
		spaceId: string;
		projectId?: string;
	}): Promise<HeldStartView[]>;
	startNow(input: { spaceId: string; holdId: string }): Promise<{
		runId: string;
	}>;
	cancel(input: { spaceId: string; holdId: string }): Promise<void>;
};
