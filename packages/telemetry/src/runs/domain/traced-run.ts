export type TracedSession = {
	harness: string;
	model: string | null;
	costUsd: number | null;
	costBasis: string;
	tokens: {
		input: number;
		output: number;
		cacheRead: number;
		cacheWrite: number;
	};
};

export type TracedStepEnd = {
	seq: number;
	openedAt: number;
	at: number;
	outcome: string;
	error: string | null;
	costUsd: number | null;
	costBasis: string;
	first: boolean;
	sessions: TracedSession[];
	gateWaits: { from: number; to: number }[];
	sleeps: { from: number; to: number; reason: string }[];
	knowledge: { searches: number; reads: number; byFile: number };
	landing?: {
		ladder: string;
		rung: string;
		tier: string | null;
		unsure?: true;
	};
};

export type TracedStep = {
	id: string;
	nodeId: string;
	nodeType: string;
	visit: number;
	parentStepId: string | null;
	deviceId: string;
	rung?: string;
	ends: TracedStepEnd[];
};

export type TracedRunEnd = {
	seq: number;
	openedAt: number;
	at: number;
	status: string;
	reason: string | null;
	endReason: string;
	first: boolean;
	neededYou: boolean;
};

export type TracedRun = {
	runId: string;
	projectId: string | null;
	flowName: string | null;
	trigger: string;
	startedAt: number | null;
	ends: TracedRunEnd[];
	steps: TracedStep[];
	test: boolean;
};

export type RecordedFact = { seq: number } & (
	| { kind: "step-ended"; stepId: string }
	| { kind: "run-ended" }
	| {
			kind: "scored";
			score: string;
			value: number;
			label: string | null;
			by: string | null;
	  }
);
