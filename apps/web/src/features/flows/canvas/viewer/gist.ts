import { type NodeSample, stepOutcomeLabel } from "@nightshift/client";
import {
	FILE_FORMAT,
	type FlowNode,
	type JsonValue,
	mainOutputField,
	outputFieldShape,
	SHAPE_KINDS,
	type ShapeKind,
} from "@nightshift/flows";

type Schema = Record<string, unknown>;

export const GIST_MAX = 120;
const TEXT_SCAN = 2000;
const RECORD_KEYS = 3;
const ITEM_NAMES = ["title", "name", "label", "id", "url"];

const made = new WeakMap<object, string | null>();

export function gist(
	value: JsonValue | undefined,
	options: { shape?: Schema; lastLine?: boolean } = {},
): string | null {
	if (value === undefined || value === null) return null;
	if (typeof value === "string") {
		return options.shape?.format === FILE_FORMAT
			? fileName(value)
			: textLine(value, options.lastLine === true);
	}
	if (typeof value === "number") return String(value);
	if (typeof value === "boolean") return value ? "Yes" : "No";
	const known = made.get(value);
	if (known !== undefined) return known;
	const line = Array.isArray(value) ? listGist(value) : recordGist(value);
	made.set(value, line);
	return line;
}

function textLine(text: string, last: boolean): string | null {
	const part = last ? text.slice(-TEXT_SCAN) : text.slice(0, TEXT_SCAN);
	const lines = part
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line !== "");
	const line = last ? lines.at(-1) : lines[0];
	return line === undefined ? null : cut(line, GIST_MAX);
}

function fileName(path: string): string | null {
	const name = path.trim().split(/[\\/]/).at(-1);
	return name ? cut(name, GIST_MAX) : null;
}

function listGist(list: readonly JsonValue[]): string {
	if (list.length === 0) return "No items";
	const count = `${list.length} ${list.length === 1 ? "item" : "items"}`;
	const first = itemGist(list[0]);
	return first === null ? count : `${count} · first: ${first}`;
}

function recordGist(record: { [key: string]: JsonValue }): string {
	const keys = Object.keys(record);
	if (keys.length === 0) return "No fields";
	const named = keys.slice(0, RECORD_KEYS).join(", ");
	const more = keys.length > RECORD_KEYS ? ", …" : "";
	return `${keys.length} ${keys.length === 1 ? "field" : "fields"}: ${named}${more}`;
}

function itemGist(item: JsonValue | undefined): string | null {
	if (item === undefined || item === null) return null;
	if (typeof item === "object" && !Array.isArray(item)) {
		for (const key of ITEM_NAMES) {
			const name = item[key];
			if (typeof name === "string" || typeof name === "number")
				return gist(name);
		}
		return gist(item);
	}
	if (Array.isArray(item)) {
		return `${item.length} ${item.length === 1 ? "item" : "items"}`;
	}
	return gist(item);
}

function cut(text: string, max: number): string {
	return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export type SampleLine =
	| { kind: "running" }
	| { kind: "absent" }
	| { kind: "output"; text: string; field: string }
	| { kind: "pinned"; text: string | null; field: string }
	| { kind: "skipped"; outcome: string };

type LineSample = Pick<NodeSample, "endedAt" | "outcome" | "outputs">;

export function sampleLine(
	node: FlowNode,
	sample: LineSample | undefined,
): SampleLine {
	if (sample === undefined) return { kind: "absent" };
	if (sample.endedAt === null) return { kind: "running" };
	return { kind: "output", ...outputLine(node, sample) };
}

export function markedLine(
	node: FlowNode,
	mark: { kind: "pinned" } | { kind: "skipped"; outcome: string },
	pinned: LineSample | undefined,
): SampleLine {
	if (mark.kind === "skipped")
		return { kind: "skipped", outcome: mark.outcome };
	return pinned === undefined
		? { kind: "pinned", text: null, field: mainOutputField(node) }
		: { kind: "pinned", ...outputLine(node, pinned) };
}

function outputLine(
	node: FlowNode,
	sample: LineSample,
): { text: string; field: string } {
	const field = mainOutputField(node);
	const { outputs } = sample;
	const text =
		gist(Object.hasOwn(outputs, field) ? outputs[field] : undefined, {
			shape: outputFieldShape(node, field),
			lastLine: field === "log_tail",
		}) ?? (sample.outcome ? stepOutcomeLabel(sample.outcome) : "No output");
	return { text, field };
}

export function shapeLabel(
	value: JsonValue | undefined,
	shape: Schema | undefined,
): string | null {
	const kind = shapeKindOf(shape) ?? valueKind(value);
	return kind === null
		? null
		: (SHAPE_KINDS.find((entry) => entry.kind === kind)?.label ?? null);
}

function shapeKindOf(shape: Schema | undefined): ShapeKind | null {
	if (shape === undefined) return null;
	if (shape.format === FILE_FORMAT) return "file";
	switch (shape.type) {
		case "string":
			return Array.isArray(shape.enum) ? "choice" : "text";
		case "integer":
			return "integer";
		case "number":
			return "number";
		case "boolean":
			return "boolean";
		case "array":
			return "list";
		case "object":
			return "object";
		default:
			return null;
	}
}

function valueKind(value: JsonValue | undefined): ShapeKind | null {
	if (value === undefined || value === null) return null;
	if (typeof value === "string") return "text";
	if (typeof value === "number")
		return Number.isInteger(value) ? "integer" : "number";
	if (typeof value === "boolean") return "boolean";
	return Array.isArray(value) ? "list" : "object";
}
