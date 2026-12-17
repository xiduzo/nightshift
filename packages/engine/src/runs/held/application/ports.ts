import type {
	Actor,
	ForecastHour,
	HeldStartView,
	PastYears,
	StartRunInput,
	UsualShare,
} from "../../../contract";
import type { RunSummary } from "../../../read";
import type {
	HeldStart,
	HeldStartEnded,
	HeldStartMove,
	HeldTrigger,
} from "../domain/held-start";
import type { HourPick } from "../domain/start-steps";

export type HeldStartLog = {
	open(): Promise<HeldStart[]>;
	held(start: HeldStart): Promise<void>;
	moved(move: HeldStartMove & { projectId: string }): Promise<void>;
	ended(end: HeldStartEnded & { projectId: string }): Promise<void>;
};

/** @filledBy engine/wire */
export type StartHours = {
	pick(from: number, until: number): Promise<HourPick>;
	hours(from: number, until: number): Promise<ForecastHour[]>;
	usual(
		at: readonly number[],
	): Promise<{ years: PastYears; usual: (UsualShare | null)[] } | null>;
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
