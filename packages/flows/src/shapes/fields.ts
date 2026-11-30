import {
	definitionOf,
	type Flow,
	type FlowInputDef,
	type FlowNode,
	type FlowNodeType,
	type FlowOutputDef,
	type FlowVariableDef,
	type outputFieldsByType,
} from "../flow";
import type {
	callEachOutputFields,
	cascadeOutputFields,
	confidenceField,
} from "../nodes";
import { convertDataShape } from "./convert";

type Schema = Record<string, unknown>;

const text: Schema = { type: "string" };
const whole: Schema = { type: "integer" };
const number: Schema = { type: "number" };
const anything: Schema = {};

type FieldShapes<T extends FlowNodeType> = Record<
	(typeof outputFieldsByType)[T][number],
	Schema
>;

export const OUTPUT_FIELD_SHAPES: { [T in FlowNodeType]: FieldShapes<T> } = {
	agent: {
		outcome: text,
		output: text,
		summary: text,
		data: anything,
		note: text,
		visit: whole,
		session_id: text,
	},
	command: {
		outcome: text,
		exit_code: whole,
		log_tail: text,
		data: anything,
		visit: whole,
	},
	decision: { outcome: text, note: text, visit: whole },
	call: {
		outcome: text,
		ended: text,
		end_message: text,
		end_report: text,
		visit: whole,
	},
	value: { outcome: text, data: anything, note: text, visit: whole },
	wait: {
		outcome: text,
		waited_minutes: number,
		log_tail: text,
		data: anything,
		visit: whole,
	},
	tool: { outcome: text, data: anything, text, visit: whole },
	end: { outcome: text, message: text, report: text, visit: whole },
	join: { outcome: text, data: { type: "object" }, visit: whole },
	lease: {
		outcome: text,
		name: text,
		holder: text,
		holder_title: text,
		waited_minutes: number,
		visit: whole,
	},
	service: { outcome: text, data: anything, log_tail: text, visit: whole },
	"since-last-run": { outcome: text, data: sinceData(false), visit: whole },
	convert: { outcome: text, data: anything, text, note: text, visit: whole },
	"web-request": {
		outcome: text,
		status: whole,
		headers: { type: "object", additionalProperties: text },
		body: anything,
		visit: whole,
	},
};

function sinceData(value: boolean): Schema {
	const properties: Record<string, Schema> = {
		new: { type: "array" },
		changed: { type: "array" },
		same_count: whole,
		first_run: { type: "boolean" },
	};
	if (value) {
		properties.previous = anything;
		properties.current = anything;
	}
	return { type: "object", properties };
}

const CALL_EACH_FIELD_SHAPES: Record<
	(typeof callEachOutputFields)[number],
	Schema
> = {
	outcome: text,
	done_count: whole,
	failed_count: whole,
	blocked_count: whole,
	waiting_count: whole,
	summary: text,
	results: {
		type: "array",
		items: {
			type: "object",
			properties: {
				id: text,
				title: text,
				state: text,
				reason: text,
				outputs: { type: "object" },
			},
		},
	},
	visit: whole,
};

const CASCADE_FIELD_SHAPES: Record<
	(typeof cascadeOutputFields)[number] | typeof confidenceField,
	Schema
> = { tier: text, tries: whole, confidence: number };

export const RESERVED_DATA_KEYS = ["outcome", "scores"] as const;

export type TypedOutput = {
	field: string;
	schema: Schema | undefined;
	inferred: boolean;
};

export function typedOutput(node: FlowNode): TypedOutput | null {
	const field = definitionOf(node).typedOutputField(node);
	if (field === null) return null;
	const own = node as { output?: Schema; outputInferred?: true };
	return {
		field,
		schema:
			own.output ??
			(node.type === "convert" ? convertDataShape(node) : undefined),
		inferred: own.output !== undefined && own.outputInferred === true,
	};
}

export function mainOutputField(node: FlowNode): string {
	return definitionOf(node).mainOutputField(node);
}

export function outputFieldShape(
	node: FlowNode,
	field: string,
	called?: Flow | null,
): Schema | undefined {
	if (node.type === "call" && node.each !== undefined) {
		if (field === "results" && called) return eachResultsShape(called);
		return own(CALL_EACH_FIELD_SHAPES, field);
	}
	if (node.type === "since-last-run" && node.value !== undefined) {
		if (field === "data") return sinceData(true);
	}
	const typed = typedOutput(node);
	if (typed?.field === field && typed.schema !== undefined) {
		return typed.schema;
	}
	if (node.type === "convert" && field === "data") {
		return convertDataShape(node);
	}
	const shape =
		own<Schema>(OUTPUT_FIELD_SHAPES[node.type], field) ??
		own(CASCADE_FIELD_SHAPES, field);
	if (shape !== undefined || node.type !== "call" || !called) return shape;
	const output = called.outputs.find((candidate) => candidate.name === field);
	return output === undefined ? undefined : flowOutputShape(output);
}

function eachResultsShape(called: Flow): Schema {
	const { results } = CALL_EACH_FIELD_SHAPES;
	const items = results.items as Schema;
	const properties = items.properties as Record<string, Schema>;
	return {
		...results,
		items: {
			...items,
			properties: {
				...properties,
				outputs: {
					type: "object",
					properties: Object.fromEntries(
						called.outputs.map((output) => [
							output.name,
							flowOutputShape(output),
						]),
					),
				},
			},
		},
	};
}

export function flowOutputShape(output: FlowOutputDef): Schema {
	if (output.type === undefined) return anything;
	return typeShape(output.type, output.schema);
}

export function variableShape(variable: FlowVariableDef): Schema {
	return typeShape(variable.type, variable.schema);
}

export function inputShape(input: FlowInputDef): Schema {
	switch (input.type) {
		case "choice":
			return input.options && input.options.length > 0
				? { type: "string", enum: [...input.options] }
				: text;
		case "json":
			return anything;
		default:
			return typeShape(input.type);
	}
}

function typeShape(
	type: "text" | "number" | "boolean" | "json",
	schema?: Schema,
): Schema {
	switch (type) {
		case "text":
			return text;
		case "number":
			return number;
		case "boolean":
			return { type: "boolean" };
		case "json":
			return schema ?? anything;
	}
}

function own<T>(record: Record<string, T>, key: string): T | undefined {
	return Object.hasOwn(record, key) ? record[key] : undefined;
}
