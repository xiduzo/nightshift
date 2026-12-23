export type PathStep = {
	id: string;
	nodeId: string;
	startedAt: number;
	endedAt: number | null;
	outcome: string | null;
	costUsd: number;
	gate: { openedAt: number } | null;
	scope: { parentStepId: string } | null;
};

export type RunPath<Metrics> = {
	status: string;
	endedAt: number | null;
	lastActivityAt: number;
	costUsd: number;
	cleaner: boolean | null;
	metrics: Metrics;
	flowRevision: string | null;
	endNodes: readonly string[];
	traversals: Readonly<Record<string, number>>;
	steps: readonly PathStep[];
};
