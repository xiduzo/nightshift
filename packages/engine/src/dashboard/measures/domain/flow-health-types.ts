import type { RunResult, RunStatus } from "../../../run-status";
import type { EnergyPosition } from "./energy-position";
import type { Spread } from "./measure-types";
import type { NeededYouReason } from "./runs";
import type { CostSteadiness } from "./spend-types";

export type LatestReport = {
	runId: string;
	stepId: string;
	endedAt: number;
	result: RunResult;
	excerpt: string;
	more: boolean;
};

export type LastFlowRun = {
	runId: string;
	status: RunStatus;
	startedAt: number;
	cleaner: boolean | null;
};

export const LAST_FLOW_RUNS = 10;

export type FlowHealthRow = {
	name: string;
	last: LastFlowRun | null;
	lastRuns: LastFlowRun[];
	runs: number;
	rate: number | null;
	cost: Spread | null;
	tokenUse: Spread | null;
	energy: Spread | null;
	energyLast: {
		wh: number;
		measuredWh: number;
		position: EnergyPosition | null;
	} | null;
	cleaner: { in: number; of: number } | null;
	unfinished: { count: number; costUsd: number; tokens: number };
	unknownCost: number;
	freeRuns: number;
	report?: LatestReport;
	watch: FlowWatch;
	steady: { cost: CostSteadiness | null; time: CostSteadiness | null };
};

export const FLOW_LEVELS = ["decide", "check", "own"] as const;
export type FlowLevel = (typeof FLOW_LEVELS)[number];

export type AttentionCount = { planned: number; unplanned: number };

export type AttentionCause = {
	reason: NeededYouReason;
	planned: boolean;
	times: number;
	nodeId?: string;
	question?: string;
};

export type FlowAttention = AttentionCount & {
	before: AttentionCount;
	causes: AttentionCause[];
	perWeek: number[];
};

export type FlowSignal = {
	kind: "failing" | "nothing" | "cost" | "length" | "slow";
	severe: boolean;
	since: number;
	runId: string;
	count?: number;
	now?: number;
	usual?: { low: number; high: number };
};

export type FlowWatch = {
	level: { level: FlowLevel; since: number } | null;
	attention: FlowAttention;
	length: Spread | null;
	signals: FlowSignal[];
};

export type WatchedFlow = {
	key: string;
	projectId: string;
	flow: string;
	level: FlowWatch["level"];
	signals: FlowSignal[];
	lastAt: number;
};

export type SpaceWatch = {
	perWeek: number[];
	levels: Record<FlowLevel, number>;
	watched: number;
	flows: WatchedFlow[];
};
