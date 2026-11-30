import {
	type AgentNode,
	type AgentTier,
	type CallNode,
	type CallTier,
	type DecisionNode,
	type DecisionTier,
	isPersonTier,
	type PersonTier,
	type ValueNode,
	type ValueTier,
} from "../../nodes";
import type { FlowNode } from "../schema";

export type CascadeNode = AgentNode | DecisionNode | ValueNode | CallNode;

type AnyTier = AgentTier | DecisionTier | ValueTier | CallTier | PersonTier;

export function cascadeOf(node: FlowNode): readonly AnyTier[] | undefined {
	switch (node.type) {
		case "agent":
		case "decision":
		case "value":
		case "call":
			return node.cascade;
		default:
			return undefined;
	}
}

export function hasCascade(node: FlowNode): node is CascadeNode {
	return cascadeOf(node) !== undefined;
}

export function personTierIndex(node: FlowNode): number | null {
	const tiers = cascadeOf(node) ?? [];
	const index = tiers.findIndex((tier) => isPersonTier(tier));
	return index === -1 ? null : index;
}

export function lastModelTier(node: FlowNode): number {
	return (cascadeOf(node) ?? []).findLastIndex((tier) => !isPersonTier(tier));
}

function defined<T extends object>(value: T): T {
	return Object.fromEntries(
		Object.entries(value).filter(([, field]) => field !== undefined),
	) as T;
}

function union(
	a: readonly string[] | undefined,
	b: readonly string[] | undefined,
): string[] | undefined {
	const names = [...new Set([...(a ?? []), ...(b ?? [])])];
	return names.length > 0 ? names : undefined;
}

export function tierNode<N extends FlowNode>(node: N, index: number): N | null;
export function tierNode(node: FlowNode, index: number): FlowNode | null {
	const tier = cascadeOf(node)?.[index];
	if (tier === undefined || isPersonTier(tier)) return null;
	switch (node.type) {
		case "agent": {
			const own = tier as AgentTier;
			const { cascade: _cascade, profile: _p, ...rest } = node;
			return defined({
				...rest,
				profile: own.profile,
				harness: own.harness,
				model: own.model,
				effort: own.effort ?? node.effort,
				permissionMode: own.permissionMode ?? node.permissionMode,
				clis: union(node.clis, own.clis),
				connections: union(node.connections, own.connections),
				session: own.session ?? "fresh",
			}) satisfies AgentNode;
		}
		case "decision":
		case "value": {
			const own = tier as DecisionTier | ValueTier;
			const {
				cascade: _cascade,
				profile: _p,
				decider: _d,
				model: _m,
				address: _a,
				...rest
			} = node;
			return defined({
				...rest,
				profile: own.profile,
				decider: own.decider,
				model: own.model,
				address: own.address,
			}) as DecisionNode | ValueNode;
		}
		case "call": {
			const own = tier as CallTier;
			const { cascade: _cascade, ...rest } = node;
			const flow = own.flow ?? node.flow;
			const inputs =
				flow === node.flow
					? { ...node.inputs, ...own.inputs }
					: { ...own.inputs };
			return { ...rest, flow, inputs } satisfies CallNode;
		}
		default:
			return null;
	}
}

export function withTierNode<N extends FlowNode>(
	node: N,
	index: number,
	resolved: FlowNode,
): N {
	const tiers = cascadeOf(node);
	const tier = tiers?.[index];
	if (tiers === undefined || tier === undefined || isPersonTier(tier)) {
		return node;
	}
	let written: AnyTier = tier;
	if (resolved.type === "agent") {
		written = defined({
			...(tier as AgentTier),
			harness: resolved.harness,
			model: resolved.model,
			effort: resolved.effort,
			permissionMode: resolved.permissionMode,
			clis: resolved.clis,
			connections: resolved.connections,
		});
	} else if (resolved.type === "decision" || resolved.type === "value") {
		const { address: _old, ...own } = tier as DecisionTier | ValueTier;
		written = defined({
			...own,
			decider: resolved.decider,
			model: resolved.model,
			address: resolved.address,
		});
	}
	const cascade = tiers.map((each, at) => (at === index ? written : each));
	return { ...node, cascade } as N;
}

export function tierUsers(node: FlowNode): { index: number; node: FlowNode }[] {
	const tiers = cascadeOf(node) ?? [];
	return tiers.flatMap((_tier, index) => {
		const tier = tierNode(node, index);
		return tier === null ? [] : [{ index, node: tier }];
	});
}
