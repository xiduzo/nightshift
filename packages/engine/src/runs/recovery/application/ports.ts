import type { LoggedEvent, SleepFact } from "../../../log";

export type OpenWork = {
	pruneCheckpoints(): Promise<void>;
	openHere(): Promise<Map<string, LoggedEvent[]>>;
	close(
		runId: string,
		cut: { kind: "interrupted"; reason: string; waits?: boolean },
	): Promise<void>;
	notContinued(runId: string, reason: string): Promise<void>;
	letGo(runId: string): Promise<void>;
};

export type Workplaces = {
	there(path: string): Promise<boolean>;
};

export type Waits = {
	sleeping(): Promise<Map<string, SleepFact>>;
	waitedFor(
		projectId: string,
		signal: string,
	): Promise<{ runId: string; here: boolean }[]>;
};
