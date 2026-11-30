import { z } from "zod";
import { labelSchema, nameSchema, nodeIdSchema } from "../names";
import type { NodeText } from "./texts";

export const jsonSchemaSchema = z.record(z.string(), z.unknown());

export const outputInferredSchema = z.literal(true).optional();

export function isObjectSchema(schema: Record<string, unknown>): boolean {
	return (
		schema.type === "object" ||
		(typeof schema.properties === "object" && schema.properties !== null)
	);
}

export type JsonValue =
	| string
	| number
	| boolean
	| null
	| JsonValue[]
	| { [key: string]: JsonValue };

const position = z.object({ x: z.number(), y: z.number() });

export const variableWriteSchema = z.object({
	variable: nameSchema,
	value: z.string().optional(),
	expression: z.string().optional(),
	on: z.array(labelSchema).optional(),
});
export type VariableWrite = z.infer<typeof variableWriteSchema>;

export const holdScopeSchema = z.union([
	z.literal("run"),
	z.object({ section: z.string().min(1) }),
]);

export const nodeBase = {
	id: nodeIdSchema,
	label: z.string().optional(),
	position,
	timeoutMinutes: z.number().int().positive().optional(),
	set: z.array(variableWriteSchema).optional(),
};

export const nodeBaseTexts: readonly NodeText[] = [
	{ at: "set[].value", self: true },
	{ at: "set[].expression", kind: "rule", self: true },
];

export const nodeBasePlain: readonly string[] = ["label"];

export type NodeCheck = {
	error: (message: string) => void;
	warning: (message: string) => void;
	template: (text: string, where: string) => void;
	commandTemplate: (text: string, where: string) => void;
	rule: (expr: string, subject: string, also?: readonly string[]) => void;
	eventRule: (expr: string, subject: string) => void;
	dataRule: (expr: string, subject: string) => void;
	routed: (outcome: string) => boolean;
	section: (id: string) => readonly string[] | null;
};
