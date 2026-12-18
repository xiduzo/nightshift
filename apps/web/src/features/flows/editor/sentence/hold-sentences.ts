import { type FlowNode, nodeOutcomes } from "@nightshift/flows";
import {
	firstLine,
	goesTo,
	joined,
	listed,
	minutes,
	part,
	type Sentence,
	type SentenceContext,
	setOr,
	short,
	timeLimit,
} from "./sentence-model";

type NodeOf<T extends FlowNode["type"]> = Extract<FlowNode, { type: T }>;

type Until = NodeOf<"wait">["until"];

function untilText(until: Until): string {
	switch (until.kind) {
		case "duration":
			return `${minutes(until.minutes)} passed`;
		case "time":
			return `it is ${until.at}`;
		case "command":
			return `${short(until.command, 28)} passes`;
		case "signal":
			return `the signal ${until.name}`;
		case "url":
			return `${short(until.url, 28)} answers`;
		case "any":
			return `the signal ${until.signal.name} or a command`;
	}
}

function everyOf(until: Until): number | null {
	if (until.kind === "command" || until.kind === "url")
		return until.everyMinutes;
	if (until.kind === "any") return until.command.everyMinutes;
	return null;
}

export function waitSentence(
	node: NodeOf<"wait">,
	ctx: SentenceContext,
): Sentence {
	const every = everyOf(node.until);
	const answers = nodeOutcomes(node).filter((outcome) => outcome !== "timeout");
	return [
		[
			"Wait until",
			part("until", "What it waits for", untilText(node.until), "you"),
			...(every === null
				? []
				: [
						", check every",
						part("every", "Check every", minutes(every), "you"),
					]),
			"and stop after",
			timeLimit(node, ctx),
		],
		[
			"It answers",
			part("outcomes", "Outcomes", joined(answers), setOr(node.outcomes)),
			". After the limit it goes to",
			part(
				"timeout-goes",
				"After the limit",
				goesTo(ctx.flow, node, "timeout"),
				"default",
			),
		],
	];
}

export function leaseSentence(
	node: NodeOf<"lease">,
	ctx: SentenceContext,
): Sentence {
	return [
		[
			"Hold",
			part("name", "Lease name", node.name, "you", true),
			"for",
			part(
				"scope",
				"Held until",
				node.scope === undefined || node.scope === "run"
					? "the whole run"
					: "its Section",
				setOr(node.scope),
			),
		],
		[
			"Wait for a turn up to",
			part(
				"wait",
				"Wait for a turn",
				node.waitMinutes ? minutes(node.waitMinutes) : "no wait",
				setOr(node.waitMinutes),
			),
			", then go",
			part(
				"busy",
				"When it stays busy",
				goesTo(ctx.flow, node, "busy"),
				"default",
			),
		],
	];
}

export function serviceSentence(
	node: NodeOf<"service">,
	_ctx: SentenceContext,
): Sentence {
	const ready = node.ready.url
		? `${short(node.ready.url, 28)} answers`
		: node.ready.command
			? `${short(node.ready.command, 28)} passes`
			: "it starts";
	return [
		[
			"Start",
			part("start", "Command", short(firstLine(node.start), 36), "you", true),
		],
		[
			"It is ready when",
			part("ready", "Ready when", ready, "you"),
			", within",
			part(
				"ready-limit",
				"Start limit",
				minutes(node.ready.timeoutMinutes ?? 5),
				setOr(node.ready.timeoutMinutes),
			),
			", and stops",
			part(
				"scope",
				"Stops",
				node.scope === undefined || node.scope === "run"
					? "when the run ends"
					: "when it leaves its Section",
				setOr(node.scope),
			),
			...(node.secrets?.length
				? [
						"with",
						part("secrets", "Secrets it gets", listed(node.secrets), "you"),
					]
				: []),
		],
	];
}
