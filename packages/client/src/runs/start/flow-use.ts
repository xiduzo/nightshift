export type FlowUse = {
	manual: number;
	runs: number;
};

export const FLOW_USE_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

export function rankFlowsByUse(
	names: readonly string[],
	runs: readonly {
		flowName: string | null;
		createdAt: number;
		trigger: { kind: string };
	}[],
	now: number,
	windowMs = FLOW_USE_WINDOW_MS,
): { name: string; use: FlowUse }[] {
	const uses = new Map<string, FlowUse>();
	for (const run of runs) {
		if (run.flowName === null || run.createdAt < now - windowMs) continue;
		const use = uses.get(run.flowName) ?? { manual: 0, runs: 0 };
		use.runs += 1;
		if (run.trigger.kind === "manual") use.manual += 1;
		uses.set(run.flowName, use);
	}
	return names
		.map((name) => ({ name, use: uses.get(name) ?? { manual: 0, runs: 0 } }))
		.sort(
			(a, b) =>
				b.use.manual - a.use.manual ||
				b.use.runs - a.use.runs ||
				a.name.localeCompare(b.name),
		);
}
