import type { FlowDiff, FlowDiffSummary } from "@nightshift/flows";
import type { AuthoringRun } from "./authoring";
import type { TerminalCost, TerminalRunStatus } from "./terminal-runs";

export type HistoryRun = {
	id: string;
	flow: string | null;
	title: string;
	status: string;
	result: string | null;
	reason: string | null;
	startedBy: string;
	startedAt: number;
	endedAt: number | null;
	cost: TerminalCost;
	test?: { pinned: string[]; skipped: string[] };
};

export type HistoryStepCost = {
	stepId: string;
	nodeId: string;
	flow: string | null;
	visit: number;
	usd: number;
	estimated: boolean;
	missing: number;
	calls: number;
	ms: number | null;
	sessions: number;
};

export type HistoryRunDetail = {
	run: AuthoringRun;
	flowName: string | null;
	startedAt: number;
	endedAt: number | null;
	cost: TerminalCost;
	revisionId: string | null;
	tokens: {
		input: number;
		output: number;
		cacheRead: number;
		cacheWrite: number;
	} | null;
	steps: HistoryStepCost[];
};

export type HistoryRevision = {
	id: string;
	at: number;
	kind: string;
	by: string | null;
	current: boolean;
	changes: FlowDiffSummary | null;
};

export type HistoryPort = {
	flowName: string;
	aboutRunId?: string;
	runs(query: {
		flow?: string;
		statuses?: TerminalRunStatus[];
		limit: number;
	}): Promise<HistoryRun[]>;
	run(runId: string): Promise<HistoryRunDetail | null>;
	transcript(
		runId: string,
		step: string,
	): Promise<{
		nodeId: string;
		lines: string[];
		holds: "whole" | "so-far" | "cut";
	} | null>;
	spend(days: number): Promise<unknown>;
	revisions(flow: string): Promise<HistoryRevision[] | null>;
	revision(
		flow: string,
		revisionId: string,
		against?: string,
	): Promise<{
		revision: HistoryRevision;
		against: string | null;
		diff: FlowDiff | null;
		flow: unknown;
	} | null>;
};
