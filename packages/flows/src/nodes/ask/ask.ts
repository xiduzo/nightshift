import { z } from "zod";
import { isRecord } from "../../json";
import type { JsonValue } from "../base";

export type AskFieldKind =
	| "text"
	| "choice"
	| "choices"
	| "switch"
	| "number"
	| "other";

export type AskField = {
	name: string;
	label: string;
	hint?: string;
	kind: AskFieldKind;
	required: boolean;
	options: string[];
	integer: boolean;
};

export type AskAttachment = {
	label: string;
	artifactId?: string;
	mediaType?: string;
	url?: string;
};

export type AskChoice = {
	name: string;
	label: string;
	description?: string;
	attachments?: AskAttachment[];
};

export type AskForm = {
	schema: { [key: string]: JsonValue };
	choices?: { field: string; items: AskChoice[] };
	attachments?: AskAttachment[];
	prefill?: JsonValue;
	default?: JsonValue;
};

const askAttachmentSchema = z.object({
	label: z.string(),
	artifactId: z.string().optional(),
	mediaType: z.string().optional(),
	url: z.string().optional(),
});

const askChoiceSchema = z.object({
	name: z.string(),
	label: z.string(),
	description: z.string().optional(),
	attachments: z.array(askAttachmentSchema).optional(),
});

export const askFormSchema: z.ZodType<AskForm> = z.object({
	schema: z.record(z.string(), z.json()),
	choices: z
		.object({ field: z.string(), items: z.array(askChoiceSchema) })
		.optional(),
	attachments: z.array(askAttachmentSchema).optional(),
	prefill: z.json().optional(),
	default: z.json().optional(),
}) as z.ZodType<AskForm>;

export const ASK_ANSWER = "answer";

export interface AttachmentSource {
	path?: string;
	url?: string;
	label?: string;
}

export const attachmentSourceSchema: z.ZodType<AttachmentSource> = z.object({
	path: z.string().optional(),
	url: z.string().optional(),
	label: z.string().trim().min(1).max(80).optional(),
});

export const choiceItemSchema = z.object({
	name: z.string().trim().min(1).max(200),
	label: z.string().trim().min(1).max(200),
	description: z.string().max(4000).optional(),
	attachments: z.array(attachmentSourceSchema).max(10).optional(),
});
export type ChoiceItem = z.infer<typeof choiceItemSchema>;

type Schema = { [key: string]: unknown };

function propertiesOf(schema: Schema): [string, Schema][] {
	const properties = schema.properties;
	if (!isRecord(properties)) return [];
	return Object.entries(properties).flatMap(([name, field]) =>
		isRecord(field) ? [[name, field] as [string, Schema]] : [],
	);
}

function typeOf(field: Schema): string | null {
	const { type } = field;
	if (typeof type === "string") return type;
	if (Array.isArray(type)) {
		const own = type.filter((one) => one !== "null");
		return own.length === 1 && typeof own[0] === "string" ? own[0] : null;
	}
	return null;
}

function enumOf(field: Schema): string[] | null {
	const values = field.enum;
	if (!Array.isArray(values) || values.length === 0) return null;
	return values.every((value) => typeof value === "string")
		? (values as string[])
		: null;
}

function kindOf(field: Schema): AskFieldKind {
	const type = typeOf(field);
	if (enumOf(field) !== null && (type === "string" || type === null)) {
		return "choice";
	}
	switch (type) {
		case "string":
			return "text";
		case "boolean":
			return "switch";
		case "number":
		case "integer":
			return "number";
		case "array": {
			const items = field.items;
			return isRecord(items) && enumOf(items) !== null ? "choices" : "other";
		}
		default:
			return "other";
	}
}

export function askFields(schema: Schema): AskField[] {
	const required = new Set(
		Array.isArray(schema.required)
			? schema.required.filter((name) => typeof name === "string")
			: [],
	);
	return propertiesOf(schema).map(([name, field]) => {
		const kind = kindOf(field);
		const items = isRecord(field.items) ? field.items : {};
		const options =
			kind === "choice"
				? (enumOf(field) ?? [])
				: kind === "choices"
					? (enumOf(items) ?? [])
					: [];
		return {
			name,
			label:
				typeof field.title === "string" && field.title.trim() !== ""
					? field.title
					: name,
			...(typeof field.description === "string" &&
			field.description.trim() !== ""
				? { hint: field.description }
				: {}),
			kind,
			required: required.has(name),
			options,
			integer: typeOf(field) === "integer",
		};
	});
}

export function isSimpleForm(schema: Schema): boolean {
	const fields = askFields(schema);
	return fields.length > 0 && fields.every((field) => field.kind !== "other");
}

export function withChoices(
	schema: { [key: string]: JsonValue },
	field: string,
	names: readonly string[],
): { [key: string]: JsonValue } {
	const properties = isRecord(schema.properties) ? schema.properties : {};
	const own = properties[field];
	if (!isRecord(own)) return schema;
	const values = [...names];
	const next =
		typeOf(own) === "array"
			? {
					...own,
					items: {
						...(isRecord(own.items) ? own.items : {}),
						type: "string",
						enum: values,
					},
				}
			: { ...own, type: "string", enum: values };
	return {
		...schema,
		properties: { ...properties, [field]: next } as JsonValue,
	};
}

export function choicesFieldProblem(
	schema: Schema,
	field: string,
): string | null {
	const own = propertiesOf(schema).find(([name]) => name === field)?.[1];
	if (own === undefined) return "missing";
	const type = typeOf(own);
	if (type === "string") return null;
	if (type === "array") {
		const items = isRecord(own.items) ? own.items : null;
		const itemType = items === null ? null : typeOf(items);
		if (itemType === "string" || (items !== null && enumOf(items) !== null)) {
			return null;
		}
	}
	return "type";
}

function fieldProblem(field: AskField, value: unknown): string | null {
	switch (field.kind) {
		case "text":
			return typeof value === "string" ? null : "must be text";
		case "choice":
			return typeof value === "string" &&
				(field.options.length === 0 || field.options.includes(value))
				? null
				: `must be one of: ${field.options.join(", ")}`;
		case "choices":
			return Array.isArray(value) &&
				value.every(
					(one) => typeof one === "string" && field.options.includes(one),
				)
				? null
				: `must be a list of: ${field.options.join(", ")}`;
		case "switch":
			return typeof value === "boolean" ? null : "must be true or false";
		case "number":
			if (typeof value !== "number" || !Number.isFinite(value)) {
				return "must be a number";
			}
			return field.integer && !Number.isInteger(value)
				? "must be a whole number"
				: null;
		case "other":
			return null;
	}
}

export function formDataProblem(schema: Schema, data: unknown): string | null {
	if (!isRecord(data)) return "The answer must be an object.";
	for (const field of askFields(schema)) {
		const value = data[field.name];
		if (value === undefined || value === null) {
			if (field.required) return `"${field.label}" needs an answer.`;
			continue;
		}
		const problem = fieldProblem(field, value);
		if (problem !== null) return `"${field.label}" ${problem}.`;
	}
	return null;
}
