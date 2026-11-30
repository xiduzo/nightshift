import type { VariableType } from "../flow";

type Schema = Record<string, unknown>;

export const INFER_MAX_DEPTH = 6;
export const INFER_MAX_PROPERTIES = 200;

export function inferSchema(value: unknown): Schema {
	const budget = { properties: INFER_MAX_PROPERTIES };
	return infer(value, 0, budget);
}

export function inferOutputType(
	value: unknown,
): { type: VariableType; schema?: Schema } | null {
	switch (typeof value) {
		case "string":
			return { type: "text" };
		case "number":
			return { type: "number" };
		case "boolean":
			return { type: "boolean" };
		case "object": {
			if (value === null) return null;
			const schema = inferSchema(value);
			return Object.keys(schema).length === 0
				? { type: "json" }
				: { type: "json", schema };
		}
		default:
			return null;
	}
}

function infer(
	value: unknown,
	depth: number,
	budget: { properties: number },
): Schema {
	if (value === null) return { type: "null" };
	switch (typeof value) {
		case "string":
			return { type: "string" };
		case "boolean":
			return { type: "boolean" };
		case "number":
			return { type: Number.isInteger(value) ? "integer" : "number" };
		case "object":
			break;
		default:
			return {};
	}
	if (depth >= INFER_MAX_DEPTH) return {};
	if (Array.isArray(value)) {
		if (value.length === 0) return { type: "array" };
		const items = value
			.map((item) => infer(item, depth + 1, budget))
			.reduce(merge);
		return Object.keys(items).length === 0
			? { type: "array" }
			: { type: "array", items };
	}
	const entries = Object.entries(value as Record<string, unknown>);
	if (entries.length > budget.properties) return { type: "object" };
	budget.properties -= entries.length;
	return {
		type: "object",
		properties: Object.fromEntries(
			entries.map(([key, child]) => [key, infer(child, depth + 1, budget)]),
		),
	};
}

function merge(a: Schema, b: Schema): Schema {
	if (a.type === b.type) {
		if (a.type === "object") return mergeObjects(a, b);
		if (a.type === "array") {
			if (a.items === undefined) return b;
			if (b.items === undefined) return a;
			const items = merge(a.items as Schema, b.items as Schema);
			return Object.keys(items).length === 0
				? { type: "array" }
				: { type: "array", items };
		}
		return a;
	}
	const numbers = ["integer", "number"];
	if (numbers.includes(String(a.type)) && numbers.includes(String(b.type))) {
		return { type: "number" };
	}
	return {};
}

function mergeObjects(a: Schema, b: Schema): Schema {
	const left = a.properties as Record<string, Schema> | undefined;
	const right = b.properties as Record<string, Schema> | undefined;
	if (left === undefined || right === undefined) return { type: "object" };
	const properties: Record<string, Schema> = { ...left };
	for (const [key, schema] of Object.entries(right)) {
		const known = properties[key];
		properties[key] = known === undefined ? schema : merge(known, schema);
	}
	return { type: "object", properties };
}
