import { Refusal } from "@nightshift/refusal";
import jsonata from "jsonata";
import type { JsonValue, Option } from "../../nodes";
import type { TemplateContext } from "../refs";

export function ruleContext(
	context: TemplateContext,
): Record<string, JsonValue> {
	return {
		...context.nodes,
		...context.inputs,
		run: context.run,
		vars: context.vars ?? {},
	};
}

export function isTruthy(value: unknown): boolean {
	if (value === undefined || value === null) return false;
	if (typeof value === "boolean") return value;
	if (typeof value === "number") return value !== 0;
	if (typeof value === "string") return value.length > 0;
	if (Array.isArray(value)) return value.some(isTruthy);
	if (typeof value === "object") return Object.keys(value).length > 0;
	return false;
}

export async function evaluateRule(
	expr: string,
	context: TemplateContext,
	also: Record<string, JsonValue> = {},
): Promise<JsonValue | undefined> {
	const compiled = jsonata(expr);
	const result: unknown = await compiled.evaluate({
		...ruleContext(context),
		...also,
	});
	return result as JsonValue | undefined;
}

export type RuleEvaluation = {
	option: string;
	result: JsonValue | null;
};

export type RuleOutcome = {
	matched: string | null;
	evaluated: RuleEvaluation[];
};

export async function chooseByRule(
	options: readonly Option[],
	context: TemplateContext,
): Promise<RuleOutcome> {
	const evaluated: RuleEvaluation[] = [];
	for (const option of options) {
		if (option.when === undefined || option.when.trim() === "") {
			evaluated.push({ option: option.name, result: null });
			return { matched: option.name, evaluated };
		}
		let result: JsonValue | undefined;
		try {
			result = await evaluateRule(option.when, context);
		} catch (error) {
			throw new Refusal(
				"invalid",
				`The rule of option "${option.name}" failed: ${ruleMessage(error)}`,
			);
		}
		evaluated.push({ option: option.name, result: result ?? null });
		if (isTruthy(result)) return { matched: option.name, evaluated };
	}
	return { matched: null, evaluated };
}

export async function signalOutcome(
	rules: readonly { outcome: string; when: string }[],
	data: JsonValue | undefined,
): Promise<string | null> {
	for (const rule of rules) {
		try {
			const result: unknown = await jsonata(rule.when).evaluate({
				event: data,
			});
			if (isTruthy(result)) return rule.outcome;
		} catch {}
	}
	return null;
}

export async function acceptsValue(
	expr: string,
	data: JsonValue,
): Promise<boolean> {
	const result: unknown = await jsonata(expr).evaluate({ data });
	return isTruthy(result);
}

export function ruleProblem(expr: string): string | null {
	const reads = readRule(expr);
	return "problem" in reads ? reads.problem : null;
}

export function ruleMessage(error: unknown): string {
	if (
		typeof error === "object" &&
		error !== null &&
		"message" in error &&
		typeof error.message === "string"
	) {
		return error.message;
	}
	return String(error);
}

export function ruleNames(expr: string): string[] {
	return [...new Set(ruleRefs(expr).map((ref) => ref.name))];
}

type RuleRef = { name: string; path: string[] };

type FoundRef = {
	name: string;
	step: AstNode;
	rest: readonly AstNode[];
	top: boolean;
};

type NamedStep = { name: string; step: AstNode };

type RuleItemRef = { name: string; read: string };

type RuleReads =
	| { problem: string }
	| { refs: RuleRef[]; items: RuleItemRef[]; variables: string[] };

const RULES_KEPT = 1000;

const keptRules = new Map<string, RuleReads>();

function readRule(expr: string): RuleReads {
	const known = keptRules.get(expr);
	if (known !== undefined) {
		keptRules.delete(expr);
		keptRules.set(expr, known);
		return known;
	}
	const reads = parsedReads(expr);
	if (keptRules.size >= RULES_KEPT) {
		const oldest = keptRules.keys().next();
		if (!oldest.done) keptRules.delete(oldest.value);
	}
	keptRules.set(expr, reads);
	return reads;
}

function parsedReads(expr: string): RuleReads {
	let ast: unknown;
	try {
		ast = jsonata(expr).ast();
	} catch (error) {
		return { problem: ruleMessage(error) };
	}
	const found = refsIn(ast);
	return {
		refs: found
			.filter((ref) => ref.top)
			.map(({ name, step, rest }) => ({ name, path: keysAfter(step, rest) })),
		items: found
			.filter((ref) => !ref.top)
			.map(({ name, step, rest }) => ({
				name,
				read: [name, ...keysAfter(step, rest)].map(nameInRule).join("."),
			})),
		variables: [...new Set(variableSteps(found).map((ref) => ref.name))],
	};
}

export function ruleRefs(expr: string): RuleRef[] {
	const reads = readRule(expr);
	return "problem" in reads ? [] : [...reads.refs];
}

export function ruleItemRefs(expr: string): RuleItemRef[] {
	const reads = readRule(expr);
	return "problem" in reads ? [] : [...reads.items];
}

export function ruleVariableNames(expr: string): string[] {
	const reads = readRule(expr);
	return "problem" in reads ? [] : [...reads.variables];
}

function findRefs(expr: string): FoundRef[] {
	let ast: unknown;
	try {
		ast = jsonata(expr).ast();
	} catch {
		return [];
	}
	return refsIn(ast);
}

function refsIn(ast: unknown): FoundRef[] {
	const refs: FoundRef[] = [];
	walk(ast, refs, true);
	return refs;
}

function variableSteps(found: readonly FoundRef[]): NamedStep[] {
	return found.flatMap(({ name, rest }) => {
		const [next] = rest;
		return name === "vars" &&
			next?.type === "name" &&
			typeof next.value === "string"
			? [{ name: next.value, step: next }]
			: [];
	});
}

const NOT_A_NAME = new Set([
	"and",
	"or",
	"in",
	"true",
	"false",
	"null",
	"function",
]);

function nameInRule(name: string): string {
	return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && !NOT_A_NAME.has(name)
		? name
		: `\`${name}\``;
}

export function rulePath(ref: string): string {
	const [scope, ...rest] = ref.split(".");
	const path = scope === "inputs" && rest.length > 0 ? rest : [scope, ...rest];
	return path.map((name) => nameInRule(name ?? "")).join(".");
}

export function rewriteRuleNames(
	expr: string,
	rename: (name: string) => string | undefined,
): string {
	const top = findRefs(expr).filter((ref) => ref.top);
	return rewriteSteps(expr, top, rename);
}

export function rewriteRuleVariables(
	expr: string,
	rename: (name: string) => string | undefined,
): string {
	return rewriteSteps(expr, variableSteps(findRefs(expr)), rename);
}

function rewriteSteps(
	expr: string,
	found: readonly NamedStep[],
	rename: (name: string) => string | undefined,
): string {
	let out = "";
	let cursor = 0;
	const spans = found
		.flatMap(({ name, step }) => {
			const to = rename(name);
			const span = nameSpan(expr, name, step);
			return to === undefined || to === name || span === null
				? []
				: [{ ...span, to }];
		})
		.sort((a, b) => a.start - b.start);
	for (const { start, end, quoted, to } of spans) {
		if (start < cursor) continue;
		out += expr.slice(cursor, start) + (quoted ? `\`${to}\`` : nameInRule(to));
		cursor = end;
	}
	return out + expr.slice(cursor);
}

function nameSpan(
	expr: string,
	name: string,
	step: AstNode,
): { start: number; end: number; quoted: boolean } | null {
	const end = step.position;
	if (typeof end !== "number") return null;
	const quoted = `\`${name}\``;
	if (expr.slice(end - quoted.length, end) === quoted)
		return { start: end - quoted.length, end, quoted: true };
	if (expr.slice(end - name.length, end) === name)
		return { start: end - name.length, end, quoted: false };
	return null;
}

type AstNode = {
	type?: string;
	value?: unknown;
	steps?: AstNode[];
	[key: string]: unknown;
};

const OVER_EACH_VALUE = new Set(["predicate", "stages", "group"]);

function walk(node: unknown, refs: FoundRef[], top: boolean): void {
	if (Array.isArray(node)) {
		for (const child of node) walk(child, refs, top);
		return;
	}
	if (typeof node !== "object" || node === null) return;
	const ast = node as AstNode;
	if (ast.type === "path" && Array.isArray(ast.steps)) {
		walkPath(ast.steps, refs, top);
		walk(stepChildren(ast), refs, false);
		return;
	}
	if (ast.type === "name") {
		if (typeof ast.value === "string")
			refs.push({ name: ast.value, step: ast, rest: [], top });
		return;
	}
	if (readsRoot(ast, top)) {
		walk(stepChildren(ast), refs, true);
		return;
	}
	for (const [key, value] of Object.entries(ast)) {
		if (key === "type" || key === "value" || key === "position") continue;
		walk(value, refs, top && !OVER_EACH_VALUE.has(key));
	}
}

function walkPath(
	steps: readonly AstNode[],
	refs: FoundRef[],
	top: boolean,
): void {
	const [first, ...rest] = steps;
	if (!first) return;
	if (readsRoot(first, top)) {
		walk(first, refs, top);
		walkPath(rest, refs, true);
		return;
	}
	if (first.type === "name" && typeof first.value === "string") {
		refs.push({ name: first.value, step: first, rest, top });
		walk(stepChildren(first), refs, false);
	} else {
		walk(first, refs, top);
	}
	for (const step of rest) walk(stepChildren(step), refs, false);
}

function readsRoot(step: AstNode, top: boolean): boolean {
	return (
		step.type === "variable" &&
		(step.value === "$" || (step.value === "" && top))
	);
}

function keysAfter(first: AstNode, rest: readonly AstNode[]): string[] {
	const keys: string[] = [];
	if (stepChildren(first).length > 0) return keys;
	for (const step of rest) {
		if (step.type !== "name" || typeof step.value !== "string") break;
		keys.push(step.value);
		if (stepChildren(step).length > 0) break;
	}
	return keys;
}

function stepChildren(step: AstNode | undefined): unknown[] {
	if (!step) return [];
	return Object.entries(step)
		.filter(
			([key]) =>
				key !== "type" &&
				key !== "value" &&
				key !== "position" &&
				key !== "steps",
		)
		.map(([, value]) => value);
}
