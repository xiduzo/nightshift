import { z } from "zod";
import {
	type FlowNode,
	hasCascade,
	lastModelTier,
	nodeProfiles,
	profileOf,
	tierUsers,
} from "../../flow";
import {
	type AgentHarnessName,
	type AgentNode,
	agentHarnessSchema,
	canMakeValue,
	cliNameSchema,
	type DecisionNode,
	deciderAddress,
	deciderMeasuresProbability,
	deciderNameSchema,
	effortSchema,
	isPersonTier,
	modelAddressSchema,
	nameSchema,
	type ProfileRef,
	permissionModeSchema,
	secretNamesIn,
	tierLabel,
	type ValueNode,
	valueDeciderNameSchema,
} from "../../nodes";

export const agentProfileSettingsSchema = z.object({
	harness: agentHarnessSchema,
	model: z.string().trim().min(1),
	effort: effortSchema.optional(),
	permissionMode: permissionModeSchema,
	clis: z.array(cliNameSchema).default([]),
	connections: z.array(nameSchema).default([]),
});
export type AgentProfileSettings = z.infer<typeof agentProfileSettingsSchema>;

export const agentProfileSchema = agentProfileSettingsSchema.extend({
	name: nameSchema,
	description: z.string().trim().max(500).optional(),
});
export type AgentProfile = z.infer<typeof agentProfileSchema>;

export const modelProfileSettingsSchema = z.object({
	decider: deciderNameSchema,
	model: z.string().trim().min(1).optional(),
	address: modelAddressSchema.optional(),
});
export type ModelProfileSettings = z.infer<typeof modelProfileSettingsSchema>;

export function modelAddressProblem(
	settings: Pick<ModelProfileSettings, "decider" | "address">,
): string | null {
	const takes = deciderAddress(settings.decider);
	if (settings.address !== undefined && takes === null) {
		return `The decider "${settings.decider}" always uses its own service, so it takes no address. Remove the address, or choose another decider.`;
	}
	if (settings.address === undefined && takes === "required") {
		return `The decider "${settings.decider}" needs an address. Add the address of its server.`;
	}
	return null;
}

export const modelProfileSchema = modelProfileSettingsSchema.extend({
	name: nameSchema,
	description: z.string().trim().max(500).optional(),
});
export type ModelProfile = z.infer<typeof modelProfileSchema>;

export const profileSettingsSchema = z.union([
	agentProfileSettingsSchema,
	modelProfileSettingsSchema,
]);
export type ProfileSettings = AgentProfileSettings | ModelProfileSettings;

export const profileSchema = z.union([agentProfileSchema, modelProfileSchema]);
export type Profile = AgentProfile | ModelProfile;

export function isAgentProfile<P extends ProfileSettings>(
	profile: P,
): profile is Extract<P, AgentProfileSettings> {
	return "harness" in profile;
}

export function profileSecrets(profile: ProfileSettings): string[] {
	if (isAgentProfile(profile)) return [];
	const address = profile.address;
	if (address === undefined) return [];
	return [
		...new Set([
			...(address.apiKey !== undefined ? [address.apiKey] : []),
			...Object.values(address.headers ?? {}).flatMap(secretNamesIn),
		]),
	];
}

export function fallbacksOf(node: FlowNode): readonly ProfileRef[] {
	if (profileOf(node) === undefined) return [];
	return "fallbacks" in node ? (node.fallbacks ?? []) : [];
}

export function everyProfileOf(node: FlowNode): ProfileRef[] {
	return [...nodeProfiles(node), ...fallbacksOf(node)];
}

export function runsAs(node: FlowNode): FlowNode[] {
	return hasCascade(node) ? tierUsers(node).map((tier) => tier.node) : [node];
}

export function cascadeProblem(node: FlowNode): string | null {
	if (node.type !== "decision" || node.cascade === undefined) return null;
	const last = lastModelTier(node);
	for (const [index, tier] of node.cascade.entries()) {
		if (isPersonTier(tier) || tier.decider === undefined) continue;
		if (deciderMeasuresProbability(tier.decider)) continue;
		if (index !== last || tier.minConfidence !== undefined) {
			return `The tier "${tierLabel(tier, index)}" of Decision node "${node.id}" uses ${tier.decider}, which gives no probability. Only the last model tier can use it, without a minimum confidence. Pick another profile, or move the tier to the end.`;
		}
	}
	return null;
}

export function placesItself(node: FlowNode): boolean {
	return (
		profileOf(node) !== undefined ||
		("device" in node && node.device !== undefined)
	);
}

export type ResolvedAgentNode = AgentNode & {
	harness: AgentHarnessName;
	model: string;
	permissionMode: NonNullable<AgentNode["permissionMode"]>;
};

export function resolveAgentNode(
	node: AgentNode,
	profile: AgentProfileSettings,
): AgentNode {
	const clis = [...new Set([...profile.clis, ...(node.clis ?? [])])];
	const connections = [
		...new Set([...profile.connections, ...(node.connections ?? [])]),
	];
	const resolved: AgentNode = {
		...node,
		harness: node.harness ?? profile.harness,
		model: node.model ?? profile.model,
		permissionMode: node.permissionMode ?? profile.permissionMode,
	};
	const effort = node.effort ?? profile.effort;
	if (effort !== undefined) resolved.effort = effort;
	if (clis.length > 0) resolved.clis = clis;
	if (connections.length > 0) resolved.connections = connections;
	return resolved;
}

export function resolveModelNode<N extends DecisionNode | ValueNode>(
	node: N,
	profile: ModelProfileSettings,
): N {
	const decider = node.decider ?? profile.decider;
	const own = decider === profile.decider;
	const model = node.model ?? (own ? profile.model : undefined);
	const address = own ? profile.address : undefined;
	const { address: _set, ...rest } = node;
	return {
		...rest,
		decider,
		...(model !== undefined ? { model } : {}),
		...(address !== undefined ? { address } : {}),
	} as N;
}

export function resolveNodeProfile(
	node: FlowNode,
	profile: ProfileSettings,
	label?: string,
): { node: FlowNode } | { problem: string } {
	const name = label ?? profileOf(node)?.profile ?? "";
	if (node.type === "agent") {
		if (isAgentProfile(profile))
			return { node: resolveAgentNode(node, profile) };
		return {
			problem: `The Agent node "${node.id}" names the profile "${name}", which is for Decision and Value nodes. Pick an agent profile.`,
		};
	}
	if (node.type !== "decision" && node.type !== "value") return { node };
	if (isAgentProfile(profile)) {
		return {
			problem: `The ${node.type === "decision" ? "Decision" : "Value"} node "${node.id}" names the profile "${name}", which is for Agent nodes. Pick a model profile.`,
		};
	}
	const resolved = resolveModelNode<DecisionNode | ValueNode>(node, profile);
	if (
		resolved.decider !== undefined &&
		resolved.address === undefined &&
		deciderAddress(resolved.decider) === "required"
	) {
		return {
			problem: `The ${node.type === "decision" ? "Decision" : "Value"} node "${node.id}" uses the decider "${resolved.decider}", which needs an address, but the profile "${name}" has none for it. Pick a profile on ${resolved.decider} with an address.`,
		};
	}
	if (
		resolved.type === "value" &&
		resolved.decider !== undefined &&
		!canMakeValue(resolved.decider)
	) {
		return {
			problem: `The Value node "${node.id}" uses the profile "${name}", whose decider cannot make a value. Pick a profile on ${valueDeciderNameSchema.options.join(", ")}.`,
		};
	}
	return { node: resolved };
}

export function resolvedAgent(node: AgentNode): ResolvedAgentNode | null {
	const { harness, model, permissionMode } = node;
	if (harness === undefined || model === undefined) return null;
	if (permissionMode === undefined) return null;
	return { ...node, harness, model, permissionMode };
}
