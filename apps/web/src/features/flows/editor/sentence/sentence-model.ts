import type { FlowRoutes } from "@nightshift/client";
import {
	dataLinks,
	type Flow,
	type FlowEdge,
	type FlowNode,
	type ProfileRef,
} from "@nightshift/flows";
import { formatSpan } from "@/shared/format";

export type Origin = "you" | "learned" | "default" | "look";

export type Part = {
	key: string;
	text: string;
	origin: Origin;
	title: string;
	code?: boolean;
};

export type Word = string | Part;

export type Sentence = Word[][];

export type StationFacts = FlowRoutes["stations"][string];

export type SentenceContext = {
	flow: Flow;
	facts: StationFacts | undefined;
	profileName: (ref: ProfileRef) => { name: string; where: string } | undefined;
	look: ReadonlySet<string>;
};

export function part(
	key: string,
	title: string,
	text: string,
	origin: Origin,
	code?: boolean,
): Part {
	return code
		? { key, title, text, origin, code }
		: { key, title, text, origin };
}

export function setOr(value: unknown): Origin {
	return value === undefined ? "default" : "you";
}

export function nameOf(node: FlowNode): string {
	return node.label?.trim() || node.id;
}

export function listed(names: readonly string[], none = "nothing"): string {
	if (names.length === 0) return none;
	if (names.length <= 3) return names.join(", ");
	return `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
}

export function joined(names: readonly string[]): string {
	return names.length === 0 ? "nothing" : names.join(" · ");
}

export function short(text: string, max = 32): string {
	const line = text.trim().split("\n")[0]?.trim() ?? "";
	return line.length > max ? `${line.slice(0, max - 1)}…` : line || "nothing";
}

export function minutes(value: number): string {
	return formatSpan(value * 60_000);
}

export function timeLimit(node: FlowNode, ctx: SentenceContext): Part {
	const origin: Origin =
		node.timeoutMinutes !== undefined
			? "you"
			: ctx.look.has(`no-limit:${node.id}`)
				? "look"
				: "default";
	return part(
		"timeout",
		"Time limit",
		node.timeoutMinutes === undefined
			? "no time limit"
			: minutes(node.timeoutMinutes),
		origin,
	);
}

export function profileText(
	profile: ProfileRef | undefined,
	ctx: SentenceContext,
	fallback: string,
): { who: string; where: string } {
	if (!profile) return { who: fallback, where: "any computer" };
	const known = ctx.profileName(profile);
	return known
		? { who: known.name, where: known.where }
		: { who: "a profile", where: "a computer of the Space" };
}

export function profileNames(
	refs: readonly ProfileRef[],
	ctx: SentenceContext,
): string[] {
	return refs.map((ref) => ctx.profileName(ref)?.name ?? "a profile");
}

export function firstLine(text: string): string {
	return (
		text
			.split("\n")
			.map((line) => line.trim())
			.find((line) => line !== "" && !/^(#|set -)/.test(line)) ?? text
	);
}

export function readsPart(node: FlowNode, ctx: SentenceContext): Part {
	const from = dataLinks(ctx.flow)
		.filter((link) => link.to === node.id)
		.map((link) => {
			const source = ctx.flow.nodes.find((other) => other.id === link.from);
			return source ? nameOf(source) : link.from;
		});
	return part(
		"reads",
		"Data it reads",
		from.length === 0 ? "nothing earlier" : `data from ${listed(from)}`,
		from.length === 0 ? "default" : "learned",
	);
}

export function outputPart(
	node: FlowNode & {
		output?: Record<string, unknown>;
		outputInferred?: true;
	},
): Part {
	const fields = Object.keys(
		(node.output?.properties as Record<string, unknown> | undefined) ?? {},
	);
	return part(
		"output",
		"Output shape",
		fields.length === 0 ? "free text" : listed(fields),
		fields.length === 0 ? "default" : node.outputInferred ? "learned" : "you",
	);
}

export function outgoing(flow: Flow, node: FlowNode): FlowEdge[] {
	return flow.edges.filter((edge) => edge.from === node.id);
}

export function goesTo(flow: Flow, node: FlowNode, outcome: string): string {
	const edge = flow.edges.find(
		(candidate) => candidate.from === node.id && candidate.outcome === outcome,
	);
	if (!edge) return "the run stops";
	const target = flow.nodes.find((other) => other.id === edge.to);
	return target ? nameOf(target) : edge.to;
}
