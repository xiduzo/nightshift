import type { agentSession, step } from "@nightshift/db/schema";
import type { ForeignEvent } from "../run-log";
import type { RunRow } from "../run-row";

export type HistoryRun = {
	id: string;
	spaceId: string;
	projectId: string;
	flowName: string | null;
	flow: string;
	bodyFlows: string;
	flowRevision: string | null;
	bodyFlowRevisions: string;
	title: string;
	worktreePath: string;
	branch: string;
	baseRef: string;
	walkerId: string;
	deviceId: string;
	deviceNames: string;
	fallbacks: string | null;
	startedBy: string | null;
	createdAt: number;
};
export type HistoryStep = {
	id: string;
	spaceId: string;
	runId: string;
	nodeId: string;
	nodeType: string;
	visit: number;
	transcriptPath: string;
	deviceId: string;
	createdAt: number;
};
export type HistorySession = {
	id: string;
	spaceId: string;
	runId: string;
	stepId: string;
	harnessSessionId: string | null;
	createdAt: number;
};

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Carried<R extends { createdAt: Date }> = Omit<R, "createdAt"> & {
	createdAt: number;
};
const carriesTheRows: [
	Same<HistoryRun, Carried<RunRow>>,
	Same<HistoryStep, Carried<typeof step.$inferSelect>>,
	Same<HistorySession, Carried<typeof agentSession.$inferSelect>>,
] = [true, true, true];
void carriesTheRows;

export type HistoryRows = {
	runs: HistoryRun[];
	steps: HistoryStep[];
	sessions: HistorySession[];
	events: ForeignEvent[];
};

export type HistoryCursors = Record<string, Record<string, number>>;

export const NO_ROWS: HistoryRows = {
	runs: [],
	steps: [],
	sessions: [],
	events: [],
};

export class MissingProjectError extends Error {
	constructor(readonly projectIds: string[]) {
		super(
			"This Device does not have the project of these runs yet. They come again once it has.",
		);
	}
}

export class ForeignRowsError extends Error {}

export type OwnStepFiles = {
	spaceId: string;
	runId: string;
	transcript: string | null;
	log: string | null;
};
