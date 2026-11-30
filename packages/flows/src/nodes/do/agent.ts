import { z } from "zod";
import {
	isObjectSchema,
	jsonSchemaSchema,
	type NodeCheck,
	nodeBase,
	outputInferredSchema,
} from "../base";
import {
	checkCascade,
	isPersonTier,
	personTierSchema,
	personTierTexts,
	RETRY_CHOICES,
	TIER_ERROR,
	tierBase,
	tierLabel,
} from "../cascade";
import {
	type BuiltInOutcome,
	checkOptions,
	EXAMPLE_DEVICE,
	type NodeDefaults,
	type NodeDefinition,
	noSecrets,
	option,
	type Position,
	takesNoValue,
} from "../definition";
import {
	type AgentHarnessName,
	agentHarnessSchema,
	cliNameSchema,
	effortSchema,
	permissionModeSchema,
} from "../harness";
import { nameSchema } from "../names";
import {
	checkNodeProfile,
	nodeProfilePlain,
	type ProfileRef,
	placed,
	placedPlain,
	profileFallbacksSchema,
	profileRefSchema,
} from "../profile";

export interface AgentTier {
	label?: string;
	tries?: number;
	profile?: ProfileRef;
	harness?: AgentHarnessName;
	model?: string;
	effort?: z.infer<typeof effortSchema>;
	permissionMode?: z.infer<typeof permissionModeSchema>;
	clis?: string[];
	connections?: string[];
	session?: "fresh" | "resume";
}

export const agentTierSchema: z.ZodType<AgentTier> = z.object({
	...tierBase,
	profile: profileRefSchema.optional(),
	harness: agentHarnessSchema.optional(),
	model: z.string().min(1).optional(),
	effort: effortSchema.optional(),
	permissionMode: permissionModeSchema.optional(),
	clis: z.array(cliNameSchema).optional(),
	connections: z.array(nameSchema).optional(),
	session: z.enum(["fresh", "resume"]).optional(),
});

export const agentNodeSchema = z.object({
	...nodeBase,
	...placed,
	type: z.literal("agent"),
	prompt: z.string(),
	skill: z.string().min(1).optional(),
	profile: profileRefSchema.optional(),
	fallbacks: profileFallbacksSchema.optional(),
	harness: agentHarnessSchema.optional(),
	model: z.string().min(1).optional(),
	effort: effortSchema.optional(),
	permissionMode: permissionModeSchema.optional(),
	session: z.enum(["fresh", "resume"]).default("fresh"),
	clis: z.array(cliNameSchema).optional(),
	idleMinutes: z.number().int().positive().optional(),
	maxTurns: z.number().int().positive().optional(),
	connections: z.array(nameSchema).optional(),
	outcomes: z.array(option).min(1).optional(),
	ask: z.enum(["person"]).optional(),
	knowledge: z.union([z.boolean(), z.array(z.string())]).optional(),
	output: jsonSchemaSchema.optional(),
	outputInferred: outputInferredSchema,
	cascade: z
		.array(z.union([personTierSchema, agentTierSchema], { error: TIER_ERROR }))
		.min(1)
		.max(8)
		.optional(),
	check: z.string().trim().min(1).max(2000).optional(),
});
export type AgentNode = z.infer<typeof agentNodeSchema>;

export const agentOutputFields = [
	"outcome",
	"output",
	"summary",
	"data",
	"note",
	"visit",
	"session_id",
] as const;

export function checkAgentNode(node: AgentNode, check: NodeCheck): void {
	if (node.prompt.trim() === "" && node.skill === undefined) {
		check.error(`Agent node "${node.id}" needs a prompt or a skill.`);
	}
	if (node.cascade !== undefined) {
		checkAgentCascade(node, check);
	} else if (node.check !== undefined) {
		check.error(
			`Agent node "${node.id}" has a check, but no cascade. Only a cascade runs a check after each try. Add a cascade, or remove the check.`,
		);
	}
	if (
		node.profile === undefined &&
		node.cascade === undefined &&
		!namesNoAgent(node)
	) {
		const unset = [
			node.harness === undefined ? "harness" : null,
			node.model === undefined ? "model" : null,
			node.permissionMode === undefined ? "permission mode" : null,
		].filter((x) => x !== null);
		if (unset.length > 0) {
			const list =
				unset.length === 1
					? unset[0]
					: `${unset.slice(0, -1).join(", ")} and ${unset.at(-1)}`;
			check.error(
				`Agent node "${node.id}" needs a profile, or its own ${list}.`,
			);
		}
	}
	checkNodeProfile(node, "Agent", check);
	check.template(node.prompt, "prompt");
	if (node.check !== undefined) check.commandTemplate(node.check, "check");
	if (node.outcomes !== undefined) {
		checkOptions(
			node.id,
			node.outcomes.map((o) => o.name),
			{ title: "Agent", kind: "outcome", picker: "the agent reports" },
			(name) => name === "fail" || name === "needs-input",
			check,
		);
	}
	if (node.output !== undefined && !isObjectSchema(node.output)) {
		check.error(
			`The output schema of agent node "${node.id}" must describe an object: give it "type": "object" or "properties".`,
		);
	}
	if (Array.isArray(node.knowledge)) checkKnowledgeFolders(node, check);
}

const MAX_KNOWLEDGE_PATH = 1024;

export function knowledgeFolderPath(input: string): string | null {
	const path = input
		.trim()
		.replace(/^(\.\/)+/, "")
		.replace(/\/+$/, "");
	if (path === "" || path.length > MAX_KNOWLEDGE_PATH) return null;
	if (/[\\\0]/.test(path)) return null;
	const parts = path.split("/");
	return parts.every((part) => part !== "" && !part.startsWith("."))
		? path
		: null;
}

function checkKnowledgeFolders(node: AgentNode, check: NodeCheck): void {
	const folders = Array.isArray(node.knowledge) ? node.knowledge : [];
	if (folders.length === 0) {
		check.error(
			`Agent node "${node.id}" lists no knowledge folders. Pick at least one, or choose Never to give the agent no knowledge.`,
		);
		return;
	}
	for (const folder of folders) {
		if (knowledgeFolderPath(folder) === null) {
			check.error(
				`Agent node "${node.id}" lists "${folder}" as a knowledge folder. Give a folder inside the knowledge, for example books or research/papers.`,
			);
		}
	}
}

function checkAgentCascade(node: AgentNode, check: NodeCheck): void {
	const tiers = node.cascade ?? [];
	const replaced = [
		node.profile !== undefined ? "a profile" : null,
		node.harness !== undefined ? "a harness" : null,
		node.model !== undefined ? "a model" : null,
	].filter((name) => name !== null);
	if (replaced.length > 0) {
		check.error(
			`Agent node "${node.id}" has a cascade and ${replaced.join(" and ")}. The tiers of the cascade name the agents. Remove ${replaced.length === 1 ? "it" : "them"} from the node.`,
		);
	}
	checkCascade(node, { title: "Agent", personChoices: RETRY_CHOICES }, check);
	tiers.forEach((tier, index) => {
		if (isPersonTier(tier)) return;
		const label = tierLabel(tier, index);
		if (tier.profile !== undefined) {
			if (typeof tier.profile !== "object") {
				check.error(
					`The tier "${label}" of Agent node "${node.id}" names the profile "${tier.profile}", but Night Shift cannot tell which computer's profile it is. Pick the profile again.`,
				);
			} else if (node.device !== undefined) {
				check.error(
					`Agent node "${node.id}" names a device, and its tier "${label}" a profile. The try runs on the profile's device. Remove the device, or the profile.`,
				);
			}
			return;
		}
		const unset = [
			tier.harness === undefined ? "harness" : null,
			tier.model === undefined ? "model" : null,
			tier.permissionMode === undefined && node.permissionMode === undefined
				? "permission mode"
				: null,
		].filter((x) => x !== null);
		if (unset.length > 0) {
			check.error(
				`The tier "${label}" of Agent node "${node.id}" needs a profile, or its own ${unset.join(", ")}.`,
			);
		}
	});
}

export function namesNoAgent(node: AgentNode): boolean {
	return (
		node.profile === undefined &&
		node.harness === undefined &&
		node.model === undefined &&
		node.permissionMode === undefined &&
		node.cascade === undefined
	);
}

export const DEFAULT_MODEL = "sonnet";

export function agentNode(
	id: string,
	position: Position,
	defaults: NodeDefaults = {},
): AgentNode {
	return {
		id,
		type: "agent",
		position,
		prompt: "",
		harness: defaults.agentHarness ?? "claude-code",
		model: defaults.agentModel ?? DEFAULT_MODEL,
		permissionMode: defaults.agentPermissionMode ?? "acceptEdits",
		session: "fresh",
	};
}

function isOwnAgentOutcome(node: AgentNode, outcome: string): boolean {
	return (
		node.outcomes !== undefined &&
		outcome !== "fail" &&
		outcome !== "needs-input"
	);
}

export const agentDefinition = {
	type: "agent",
	label: "Agent",
	family: "do",
	standsIn: true,
	outcomes: (node) => {
		const outcomes = node.outcomes
			? node.outcomes.map((o) => o.name)
			: (["pass", "fail", "needs-input"] satisfies BuiltInOutcome[]);
		return node.ask === "person"
			? outcomes.filter((name) => name !== "needs-input")
			: outcomes;
	},
	outcomeColor: (node, outcome) =>
		node.outcomes?.find((own) => own.name === outcome)?.color,
	outputFields: agentOutputFields,
	check: checkAgentNode,
	texts: [
		{ at: "prompt" },
		{ at: "check", kind: "command" },
		...personTierTexts,
	],
	plain: [
		...placedPlain,
		...nodeProfilePlain,
		"skill",
		"model",
		"outcomes[].description",
		"outcomes[].when",
		"knowledge[]",
		"cascade[].label",
		"cascade[].model",
		"cascade[].profile.device",
		"cascade[].profile.profile",
	],
	secrets: noSecrets,
	endsFlow: (node, outcome) =>
		outcome === "pass" || isOwnAgentOutcome(node, outcome),
	endedLabel: (node, outcome) =>
		isOwnAgentOutcome(node, outcome) ? outcome : "",
	touchesDevice: () => true,
	typedOutputField: () => "data",
	mainOutputField: (node) => (node.output !== undefined ? "data" : "output"),
	newNodes: { agent: { id: "agent", takes: "nothing", create: agentNode } },
	takeValue: takesNoValue,
	sample: {
		id: "scout",
		type: "agent",
		position: { x: 0, y: 0 },
		profile: { device: EXAMPLE_DEVICE, profile: "worker" },
		prompt: "Find news on {{topic}}. Already reported: {{vars.seen}}",
		output: {
			type: "object",
			properties: { links: { type: "array", items: { type: "string" } } },
		},
	},
} satisfies NodeDefinition<AgentNode, z.input<typeof agentNodeSchema>>;
