import type { Flow } from "@nightshift/flows";

type ScopedStep = {
	id: string;
	nodeId: string;
	scope: { parentStepId: string } | null;
};

export type FlowCopies = { flow: Flow; calledFlows: Record<string, Flow> };

type CalledFlows<S> = {
	ranIn(step: S): string | null;
	calls(step: S): string | null;
};

export function calledFlows<S extends ScopedStep>(
	steps: readonly S[],
	copies: () => FlowCopies,
	logged?: (step: S) => string | null,
): CalledFlows<S> {
	const byId = new Map(steps.map((step) => [step.id, step]));
	const names = new Map<string, string | null>();

	const parentOf = (step: S) =>
		step.scope ? byId.get(step.scope.parentStepId) : undefined;

	const holder = (step: S): Flow | undefined => {
		if (step.scope === null) return copies().flow;
		const parent = parentOf(step);
		const name = parent ? calls(parent) : null;
		if (name === null) return undefined;
		const called = copies().calledFlows;
		return Object.hasOwn(called, name) ? called[name] : undefined;
	};

	function calls(step: S): string | null {
		const known = names.get(step.id);
		if (known !== undefined) return known;
		names.set(step.id, null);
		let name = logged?.(step) ?? null;
		if (name === null) {
			const node = holder(step)?.nodes.find((n) => n.id === step.nodeId);
			name = node?.type === "call" ? node.flow : null;
		}
		names.set(step.id, name);
		return name;
	}

	return {
		ranIn(step) {
			const parent = parentOf(step);
			return parent ? calls(parent) : null;
		},
		calls,
	};
}
