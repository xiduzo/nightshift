import type { AgentNode, DecisionNode, ValueNode } from "@nightshift/flows";

export function withoutField<N extends AgentNode | DecisionNode | ValueNode>(
	node: N,
	key: "harness" | "model" | "effort" | "permissionMode" | "decider",
): N {
	const { [key as keyof N]: _dropped, ...rest } = node;
	return rest as N;
}

export function deciderModelHint(
	decider: { listed: number; listProblem: string | null } | undefined,
): string {
	const base = "Leave it empty to use the decider's default model.";
	if (decider?.listProblem) return `${base} ${decider.listProblem}`;
	if (decider && decider.listed > 0) {
		return `${base} The first ${decider.listed} in the list are on this computer.`;
	}
	return base;
}
