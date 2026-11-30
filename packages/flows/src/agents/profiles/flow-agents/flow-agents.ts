import type { Flow, FlowNode } from "../../../flow";
import {
	type AgentHarnessName,
	type AgentNode,
	type AgentTier,
	calledFlowNames,
	isPersonTier,
	type ProfileRef,
} from "../../../nodes";

export type FlowAgent = { harness: AgentHarnessName; model: string };

export type AgentChoice = { agent: FlowAgent; profile: ProfileRef };

export function agentKey(agent: FlowAgent): string {
	return `${agent.harness}:${agent.model}`;
}

type AgentFields = Pick<AgentTier, "profile" | "harness" | "model">;

function ownAgent(fields: AgentFields): FlowAgent | null {
	if (fields.profile !== undefined) return null;
	const { harness, model } = fields;
	if (harness === undefined || model === undefined) return null;
	return { harness, model };
}

function nodeAgents(node: FlowNode): FlowAgent[] {
	if (node.type !== "agent") return [];
	if (node.cascade === undefined) {
		const own = ownAgent(node);
		return own === null ? [] : [own];
	}
	return node.cascade.flatMap((tier) => {
		if (isPersonTier(tier)) return [];
		const own = ownAgent(tier);
		return own === null ? [] : [own];
	});
}

export function flowAgents(
	flows: readonly Flow[],
	called?: Readonly<Record<string, Flow | null>>,
): FlowAgent[] {
	const agents = new Map<string, FlowAgent>();
	const seen = new Set<Flow>();
	const visit = (flow: Flow) => {
		if (seen.has(flow)) return;
		seen.add(flow);
		for (const node of flow.nodes) {
			for (const agent of nodeAgents(node)) {
				const key = agentKey(agent);
				if (!agents.has(key)) agents.set(key, agent);
			}
			if (node.type !== "call" || called === undefined) continue;
			for (const name of calledFlowNames(node)) {
				const next = Object.hasOwn(called, name) ? called[name] : null;
				if (next) visit(next);
			}
		}
	};
	for (const flow of flows) visit(flow);
	return [...agents.values()];
}

export function prefilledProfile<P extends { harness: string; model: string }>(
	agent: FlowAgent,
	profiles: readonly P[],
): P | undefined {
	return (
		profiles.find(
			(profile) =>
				profile.harness === agent.harness && profile.model === agent.model,
		) ??
		profiles.find((profile) => profile.harness === agent.harness) ??
		profiles[0]
	);
}

export function withAgentProfiles(
	flow: Flow,
	choices: readonly AgentChoice[],
): Flow {
	const chosen = new Map(
		choices.map((choice) => [agentKey(choice.agent), choice.profile]),
	);
	if (chosen.size === 0) return flow;
	const profileOf = (fields: AgentFields): ProfileRef | undefined => {
		const own = ownAgent(fields);
		return own === null ? undefined : chosen.get(agentKey(own));
	};
	let changed = false;
	const nodes = flow.nodes.map((node) => {
		if (node.type !== "agent") return node;
		const mapped = mappedAgentNode(node, profileOf);
		if (mapped !== node) changed = true;
		return mapped;
	});
	return changed ? { ...flow, nodes } : flow;
}

function mappedAgentNode(
	node: AgentNode,
	profileOf: (fields: AgentFields) => ProfileRef | undefined,
): AgentNode {
	if (node.cascade === undefined) {
		const profile = profileOf(node);
		if (profile === undefined) return node;
		const { harness: _h, model: _m, device: _d, ...rest } = node;
		return { ...rest, profile };
	}
	let changed = false;
	const cascade = node.cascade.map((tier) => {
		if (isPersonTier(tier)) return tier;
		const profile = profileOf(tier);
		if (profile === undefined) return tier;
		changed = true;
		const { harness: _h, model: _m, ...rest } = tier;
		return { ...rest, profile };
	});
	if (!changed) return node;
	const { device: _d, ...rest } = node;
	return { ...rest, cascade };
}
