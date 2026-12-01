import { GATE_TITLE_MAX, type JsonValue } from "../../nodes";
import type { RefContext, TemplateContext, TemplateRef } from "./context";

export const TEMPLATE_REF =
	/\{\{\s*([a-z][a-z0-9_]*)((?:\.[A-Za-z0-9_-]+)*)\s*\}\}/g;

const ONLY_REF =
	/^\s*\{\{\s*([a-z][a-z0-9_]*)((?:\.[A-Za-z0-9_-]+)*)\s*\}\}\s*$/;

function toRef(raw: string, name: string, keys: string): TemplateRef {
	return { name, path: keys === "" ? [] : keys.slice(1).split("."), raw };
}

export function templateRefs(text: string): TemplateRef[] {
	const refs: TemplateRef[] = [];
	for (const [raw, name, keys] of text.matchAll(TEMPLATE_REF)) {
		if (name !== undefined) refs.push(toRef(raw, name, keys ?? ""));
	}
	return refs;
}

export function lookupRef(
	context: RefContext,
	ref: Pick<TemplateRef, "name" | "path">,
): JsonValue | undefined {
	let value: JsonValue | undefined;
	if (ref.name === "run") value = context.run;
	else if (ref.name === "vars") value = context.vars ?? {};
	else if (Object.hasOwn(context.inputs, ref.name))
		value = context.inputs[ref.name];
	else if (Object.hasOwn(context.nodes, ref.name))
		value = context.nodes[ref.name];
	else if (ref.name === "cascade" && context.cascade !== undefined)
		value = context.cascade;
	for (const key of ref.path) {
		if (value === undefined) return undefined;
		value = child(value, key);
	}
	return value;
}

function child(value: JsonValue, key: string): JsonValue | undefined {
	if (Array.isArray(value)) {
		return /^(0|[1-9][0-9]*)$/.test(key) ? value[Number(key)] : undefined;
	}
	if (typeof value === "object" && value !== null && Object.hasOwn(value, key))
		return value[key];
	return undefined;
}

function asText(value: JsonValue | undefined): string {
	if (value === undefined || value === null) return "";
	if (typeof value === "string") return value;
	if (typeof value === "object") return JSON.stringify(value);
	return String(value);
}

export function renderTemplate(text: string, context: TemplateContext): string {
	return text.replace(TEMPLATE_REF, (raw: string, name: string, keys: string) =>
		asText(lookupRef(context, toRef(raw, name, keys))),
	);
}

function isScalar(value: JsonValue): value is string | number | boolean {
	return (
		typeof value === "string" ||
		typeof value === "number" ||
		typeof value === "boolean"
	);
}

function asBlock(value: JsonValue | undefined): string | null {
	if (typeof value !== "object" || value === null) return null;
	const entries = Array.isArray(value) ? value : Object.keys(value);
	if (entries.length === 0) return "";
	if (Array.isArray(value) && value.every(isScalar)) {
		return value
			.map((item) => `- ${String(item).replace(/\n/g, "\n  ")}`)
			.join("\n");
	}
	return `\`\`\`json\n${JSON.stringify(value, null, 2)}\n\`\`\``;
}

function readableLine(line: string, context: TemplateContext): string | null {
	let out = "";
	let last = 0;
	let refs = 0;
	let filled = 0;
	let afterBlock = false;
	for (const match of line.matchAll(TEMPLATE_REF)) {
		const [raw, name = "", keys = ""] = match;
		const literal = line.slice(last, match.index);
		out += afterBlock ? literal.trimStart() : literal;
		last = match.index + raw.length;
		refs++;
		const value = lookupRef(context, toRef(raw, name, keys));
		const block = asBlock(value);
		afterBlock = block !== null && block !== "";
		if (afterBlock) {
			out = `${out.trimEnd()}\n\n${block}\n\n`;
			filled++;
		} else if (block === null) {
			const text = asText(value);
			if (text.trim() !== "") filled++;
			out += text;
		}
	}
	const tail = line.slice(last);
	out += afterBlock ? tail.trimStart() : tail;
	return refs === 0 || filled > 0 ? out : null;
}

export function renderReadable(text: string, context: TemplateContext): string {
	const lines: string[] = [];
	for (const line of text.split("\n")) {
		const rendered = readableLine(line, context);
		if (rendered !== null) lines.push(rendered);
	}
	return lines.join("\n").replace(/\n{3,}/g, "\n\n");
}

export function renderGateQuestion(
	node: { title?: string | undefined; prompt?: string | undefined },
	context: TemplateContext,
): string {
	const prompt = renderReadable(node.prompt ?? "", context);
	if (node.title === undefined) return prompt;
	const line = renderTemplate(node.title, context).replace(/\s+/g, " ").trim();
	if (line === "") return prompt;
	const title =
		line.length > GATE_TITLE_MAX
			? `${line.slice(0, GATE_TITLE_MAX - 1).trimEnd()}…`
			: line;
	return prompt.trim() === "" ? title : `${title}\n\n${prompt}`;
}

export function isOnlyRef(text: string): boolean {
	return ONLY_REF.test(text);
}

export function renderValue(text: string, context: TemplateContext): JsonValue {
	const only = ONLY_REF.exec(text);
	if (only?.[1] !== undefined) {
		return lookupRef(context, toRef(only[0], only[1], only[2] ?? "")) ?? null;
	}
	return renderTemplate(text, context);
}

export function templateEnvName(name: string, path: readonly string[]): string {
	return `NS_${[name, ...path]
		.join("_")
		.toUpperCase()
		.replace(/[^A-Z0-9_]/g, "_")}`;
}

export function renderCommand(
	text: string,
	context: TemplateContext,
): { command: string; env: Record<string, string> } {
	const env: Record<string, string> = {};
	const names = new Map<string, string>();
	const command = text.replace(
		TEMPLATE_REF,
		(raw: string, name: string, keys: string) => {
			const ref = toRef(raw, name, keys);
			const key = [ref.name, ...ref.path].join(".");
			let envName = names.get(key);
			if (envName === undefined) {
				const base = templateEnvName(ref.name, ref.path);
				envName = base;
				for (let n = 2; Object.hasOwn(env, envName); n++)
					envName = `${base}_${n}`;
				names.set(key, envName);
				env[envName] = asText(lookupRef(context, ref));
			}
			return `\${${envName}}`;
		},
	);
	return { command, env };
}
