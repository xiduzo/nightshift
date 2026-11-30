import { isRecord } from "../json";

type Schema = Record<string, unknown>;

export type SchemaAt =
	| { kind: "found"; schema: Schema }
	| { kind: "open" }
	| { kind: "missing"; index: number; keys: readonly string[] };

const INDEX = /^(0|[1-9][0-9]*)$/;

const COMBINATORS = ["anyOf", "oneOf", "allOf", "$ref", "not", "if"] as const;

const SCALARS = ["string", "number", "integer", "boolean", "null"];

export function schemaAt(schema: unknown, path: readonly string[]): SchemaAt {
	let current: unknown = schema;
	for (const [index, key] of path.entries()) {
		const next = childOf(current, key);
		if (next === "open") return { kind: "open" };
		if (next === "missing") {
			return { kind: "missing", index, keys: keysOf(current) };
		}
		current = next;
	}
	return isRecord(current)
		? { kind: "found", schema: current }
		: { kind: "open" };
}

export function keysOf(schema: unknown): readonly string[] {
	if (!isRecord(schema) || !isRecord(schema.properties)) return [];
	return Object.keys(schema.properties);
}

function childOf(schema: unknown, key: string): Schema | "open" | "missing" {
	if (!isRecord(schema)) return "open";
	if (COMBINATORS.some((name) => name in schema)) return "open";
	const type = typeOf(schema);
	if (type === undefined) return "open";
	if (SCALARS.includes(type)) return "missing";
	if (type === "array") {
		if (!INDEX.test(key)) return "missing";
		return isRecord(schema.items) ? schema.items : "open";
	}
	if (isRecord(schema.properties) && Object.hasOwn(schema.properties, key)) {
		const child = schema.properties[key];
		return isRecord(child) ? child : "open";
	}
	if (isRecord(schema.additionalProperties)) return schema.additionalProperties;
	return isRecord(schema.properties) ? "missing" : "open";
}

function typeOf(schema: Schema): string | undefined {
	if (typeof schema.type === "string") return schema.type;
	if (schema.type === undefined && "properties" in schema) return "object";
	if (schema.type === undefined && "items" in schema) return "array";
	return undefined;
}
