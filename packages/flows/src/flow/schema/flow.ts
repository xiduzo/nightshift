import { z } from "zod";
import {
	agentNodeSchema,
	callNodeSchema,
	commandNodeSchema,
	convertNodeSchema,
	decisionNodeSchema,
	deviceIdSchema,
	endNodeSchema,
	joinNodeSchema,
	jsonSchemaSchema,
	labelSchema,
	leaseNodeSchema,
	nameSchema,
	nodeIdSchema,
	serviceNodeSchema,
	sinceLastRunNodeSchema,
	toolNodeSchema,
	valueNodeSchema,
	waitNodeSchema,
	webRequestNodeSchema,
} from "../../nodes";

export const FLOW_VERSION = 9;

export const flowNodeSchema = z.discriminatedUnion("type", [
	agentNodeSchema,
	commandNodeSchema,
	decisionNodeSchema,
	callNodeSchema,
	valueNodeSchema,
	waitNodeSchema,
	toolNodeSchema,
	endNodeSchema,
	joinNodeSchema,
	leaseNodeSchema,
	serviceNodeSchema,
	sinceLastRunNodeSchema,
	convertNodeSchema,
	webRequestNodeSchema,
]);

export const outcomeSchema = labelSchema;

export const flowEdgeSchema = z.object({
	id: z.string().min(1),
	from: nodeIdSchema,
	outcome: outcomeSchema,
	to: nodeIdSchema,
	max: z.number().int().positive().optional(),
});

export const policySchema = z.object({
	usageLimitFirstWaitMinutes: z.number().positive().optional(),
	usageLimitMaxWaitMinutes: z.number().positive().optional(),
	networkGraceMinutes: z.number().positive().optional(),
	maxSteps: z.number().int().positive().optional(),
	budgetUsd: z.number().positive().optional(),
	maxTurns: z.number().int().positive().optional(),
	idleMinutes: z.number().positive().optional(),
	resumeInterruptedRuns: z.boolean().optional(),
});

export const flowInputTypeSchema = z.enum([
	"text",
	"number",
	"boolean",
	"choice",
	"json",
]);

export const flowInputSchema = z.object({
	name: nameSchema,
	type: flowInputTypeSchema.default("text"),
	label: z.string().optional(),
	description: z.string().optional(),
	default: z.string().optional(),
	options: z.array(z.string()).optional(),
	required: z.boolean().optional(),
});

export const variableTypeSchema = z.enum(["text", "number", "boolean", "json"]);

export const flowOutputSchema = z.object({
	name: nameSchema,
	value: z.string(),
	description: z.string().optional(),
	type: variableTypeSchema.optional(),
	schema: jsonSchemaSchema.optional(),
	inferred: z.literal(true).optional(),
});

const variableKeepSchema = z.enum(["project"]);

export const flowVariableSchema = z.object({
	name: nameSchema,
	type: variableTypeSchema.default("text"),
	schema: jsonSchemaSchema.optional(),
	initial: z.string().optional(),
	description: z.string().optional(),
	keep: variableKeepSchema.optional(),
});

export const sectionColors = [
	"gray",
	"red",
	"orange",
	"yellow",
	"green",
	"teal",
	"blue",
	"violet",
	"pink",
] as const;
export const sectionColorSchema = z.enum(sectionColors);

export const flowSectionSchema = z.object({
	id: z.string().min(1),
	label: z.string(),
	color: sectionColorSchema.optional(),
	description: z.string().optional(),
	nodes: z.array(nodeIdSchema),
	sections: z.array(z.string().min(1)).optional(),
});

const MAX_FLOW_DEVICES = 8;

export const flowSchema = z.object({
	version: z.literal(FLOW_VERSION),
	description: z.string().optional(),
	inputs: z.array(flowInputSchema).default([]),
	outputs: z.array(flowOutputSchema).default([]),
	variables: z.array(flowVariableSchema).optional(),
	policy: policySchema.optional(),
	devices: z.array(deviceIdSchema).max(MAX_FLOW_DEVICES).optional(),
	start: nodeIdSchema,
	nodes: z.array(flowNodeSchema),
	edges: z.array(flowEdgeSchema),
	sections: z.array(flowSectionSchema).optional(),
});

export type Flow = z.infer<typeof flowSchema>;

export function withFlowDevices(flow: Flow, devices: readonly string[]): Flow {
	const { devices: _old, ...rest } = flow;
	return devices.length > 0 ? { ...rest, devices: [...devices] } : rest;
}
export type FlowInput = z.input<typeof flowSchema>;
export type FlowNode = z.infer<typeof flowNodeSchema>;
export type Policy = z.infer<typeof policySchema>;
type OpenPolicyKey =
	| "maxSteps"
	| "resumeInterruptedRuns"
	| "budgetUsd"
	| "maxTurns";

export type ResolvedPolicy = Required<Omit<Policy, OpenPolicyKey>> &
	Pick<Policy, OpenPolicyKey>;

export type PolicyValues = Required<Omit<Policy, "budgetUsd" | "maxTurns">> & {
	budgetUsd: number | null;
	maxTurns: number | null;
};

export const DEFAULT_POLICY: Readonly<PolicyValues> = {
	usageLimitFirstWaitMinutes: 5,
	usageLimitMaxWaitMinutes: 60,
	networkGraceMinutes: 240,
	maxSteps: 500,
	resumeInterruptedRuns: true,
	budgetUsd: null,
	maxTurns: null,
	idleMinutes: 15,
};

type PolicySettings = {
	usageLimitFirstWaitMinutes: number;
	usageLimitMaxWaitMinutes: number;
	networkGraceMinutes: number;
	maxStepsPerRun: number;
	resumeInterruptedRuns: boolean;
	budgetUsd: number | null;
	maxTurns: number | null;
	idleMinutes: number;
};

export function policyFromSettings(settings: PolicySettings): PolicyValues {
	return {
		usageLimitFirstWaitMinutes: settings.usageLimitFirstWaitMinutes,
		usageLimitMaxWaitMinutes: settings.usageLimitMaxWaitMinutes,
		networkGraceMinutes: settings.networkGraceMinutes,
		maxSteps: settings.maxStepsPerRun,
		resumeInterruptedRuns: settings.resumeInterruptedRuns,
		budgetUsd: settings.budgetUsd,
		maxTurns: settings.maxTurns,
		idleMinutes: settings.idleMinutes,
	};
}
export type FlowInputDef = z.infer<typeof flowInputSchema>;
export type FlowOutputDef = z.infer<typeof flowOutputSchema>;
export type FlowVariableDef = z.infer<typeof flowVariableSchema>;
export type VariableType = z.infer<typeof variableTypeSchema>;
export type FlowEdge = z.infer<typeof flowEdgeSchema>;
export type FlowSection = z.infer<typeof flowSectionSchema>;
export type SectionColor = z.infer<typeof sectionColorSchema>;
export type Outcome = z.infer<typeof outcomeSchema>;
export type FlowNodeType = FlowNode["type"];
