import type { EnergyPosition } from "./energy-compare";
import type { DayRange } from "./measure-types";

export type FlowChange = {
	firstAt: number;
	at: number;
	saves: number;
	added: number;
	removed: number;
	changed: number;
	edges: number;
	settings: number;
};

export type ChangeMeasure = {
	runs: number;
	finished: number;
	unplanned: number;
	waitMs: number;
	workMs: number | null;
	costUsd: number | null;
	cleaner: number | null;
	energyWh: number | null;
	merged: number;
	closed: number;
	useful: number;
	rated: number;
};

export const CHANGE_TRENDS = ["better", "same", "worse"] as const;
export type ChangeTrend = (typeof CHANGE_TRENDS)[number];

export const CHANGE_VERDICTS = ["better", "same", "worse", "few"] as const;
export type ChangeVerdict = (typeof CHANGE_VERDICTS)[number];

export type ChangeComparison = {
	before: ChangeMeasure;
	after: ChangeMeasure;
	verdict: ChangeVerdict;
	trends: Record<
		| "finished"
		| "unplanned"
		| "waitMs"
		| "workMs"
		| "costUsd"
		| "cleaner"
		| "energyWh",
		ChangeTrend
	>;
	energy: EnergyPosition | null;
};

export type NoteMoment = { id: string; text: string; flow: string; at: number };

export type NoteEffect = ChangeComparison & {
	flow: string;
	since: number;
	flowChanged: boolean;
	changedAt: number | null;
};

export type NoteEffects = Record<string, NoteEffect[]>;

export type FlowNote = Omit<NoteEffect, "flow"> & { id: string; text: string };

export type ChangeRun = {
	runId: string;
	startedAt: number;
	finished: boolean;
	unplanned: number;
	costUsd: number;
};

export const MOVE_GUARDS = ["budget", "turns", "looping", "max_steps"] as const;
export type MoveGuard = (typeof MOVE_GUARDS)[number];

export const MOVE_SETUP_CAUSES = [
	"handoff",
	"usageLimit",
	"network",
	"signedOut",
] as const;
export type MoveSetupCause = (typeof MOVE_SETUP_CAUSES)[number];

export type FlowMove = { runId: string } & (
	| { kind: "edge"; nodeId: string; outcome: string; runs: number }
	| { kind: "loopLimit"; nodeId: string; outcome: string; runs: number }
	| { kind: "setup"; cause: MoveSetupCause; runs: number }
	| {
			kind: "unsure";
			nodeId: string;
			unsure: number;
			picked: number;
			tier: string | null;
	  }
	| {
			kind: "sameAnswer";
			nodeId: string;
			choice: string;
			times: number;
			of: number;
			deadline: boolean;
	  }
	| {
			kind: "notes";
			nodeId: string;
			step: string | null;
			notes: number;
			lastNote: string;
	  }
	| {
			kind: "noAnswer";
			nodeId: string;
			byDeadline: number;
			left: number;
			asked: number;
			deadline: boolean;
	  }
	| {
			kind: "sameQuestion";
			nodeId: string;
			same: number;
			asked: number;
			usd: number;
	  }
	| {
			kind: "wait";
			nodeId: string | null;
			share: number;
			waitMs: number;
			workMs: number;
	  }
	| {
			kind: "loop";
			nodeId: string;
			from: string;
			outcome: string;
			times: number;
			rounds: number;
			extraUsd: number;
	  }
	| {
			kind: "endsRuns";
			nodeId: string;
			runs: number;
			of: number;
			agent: boolean;
	  }
	| { kind: "guard"; guard: MoveGuard; runs: number }
	| { kind: "stalled"; nodeId: string; runs: number }
	| { kind: "late"; late: number; scheduled: number; usualMs: number }
	| { kind: "rate"; rated: number; useful: number; runs: number }
	| { kind: "nothing"; nothing: number; runs: number }
);

export type FlowChanges = {
	range: DayRange;
	window: { from: number; split: number; to: number };
	runs: ChangeRun[];
	changes: FlowChange[];
	pending: FlowChange | null;
	lastChange: (ChangeComparison & { change: FlowChange }) | null;
	days: ChangeComparison;
	notes: FlowNote[];
	moves: FlowMove[];
	read: number;
};
