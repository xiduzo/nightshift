import type { Flow, FlowNode, ProfileRef } from "@nightshift/flows";
import type { StationFacts } from "../sentence-model";

export type PartEdit = {
	node: (update: (node: FlowNode) => FlowNode) => void;
	flow: (update: (flow: Flow) => Flow) => void;
};

export type PartContext = {
	projectId: string;
	flow: Flow;
	node: FlowNode;
	facts: StationFacts | undefined;
	runs: number;
	edit: PartEdit | undefined;
	profileName: (ref: ProfileRef) => { name: string; where: string } | undefined;
	openFullScreen?: () => void;
};

export type NodeOf<T extends FlowNode["type"]> = Extract<FlowNode, { type: T }>;

export function editOf<T extends FlowNode["type"]>(
	ctx: PartContext,
	type: T,
): ((update: (node: NodeOf<T>) => NodeOf<T>) => void) | undefined {
	const { edit } = ctx;
	if (!edit) return undefined;
	return (update) =>
		edit.node((node) =>
			node.type === type ? update(node as NodeOf<T>) : node,
		);
}

export function without<N extends object, K extends keyof N>(
	node: N,
	key: K,
	value: N[K] | undefined,
): N {
	if (value !== undefined) return { ...node, [key]: value };
	const { [key]: _gone, ...rest } = node;
	return rest as N;
}
