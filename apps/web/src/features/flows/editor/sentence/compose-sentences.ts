import type { FlowNode } from "@nightshift/flows";
import { END_STATUS_LABEL } from "../../node-kinds";
import { cascadeText } from "./do-sentences";
import {
	listed,
	part,
	type Sentence,
	type SentenceContext,
	setOr,
	short,
	timeLimit,
} from "./sentence-model";

type NodeOf<T extends FlowNode["type"]> = Extract<FlowNode, { type: T }>;

export function callSentence(
	node: NodeOf<"call">,
	ctx: SentenceContext,
): Sentence {
	const inputs = Object.keys(node.inputs);
	const each = node.each;
	return [
		[
			"Run",
			part("flow", "Flow or kit", node.flow, "you"),
			...(each
				? [
						"for each of",
						part(
							"each",
							"For each",
							short(
								each.source.kind === "json"
									? each.source.value
									: each.source.command,
								32,
							),
							"you",
							true,
						),
					]
				: []),
		],
		[
			each ? "Each gets" : "It gets",
			part(
				"inputs",
				"Inputs",
				listed(inputs, "no inputs"),
				inputs.length ? "you" : "default",
			),
			...(each
				? [
						"on",
						part(
							"branch",
							"Branches",
							each.branch === "shared"
								? "one shared branch"
								: "a branch stacked on the one before",
							setOr(each.branch),
						),
					]
				: []),
			". It stops after",
			timeLimit(node, ctx),
			"and climbs",
			part(
				"cascade",
				"Cascade tiers",
				cascadeText(node.cascade, ctx),
				setOr(node.cascade),
			),
		],
	];
}

export function joinSentence(
	node: NodeOf<"join">,
	ctx: SentenceContext,
): Sentence {
	return [
		[
			"Wait for",
			part(
				"wait",
				"Wait for",
				node.wait === "first" ? "the first" : "all",
				setOr(node.wait),
			),
			"branches, up to",
			timeLimit(node, ctx),
		],
	];
}

export function endSentence(
	node: NodeOf<"end">,
	_ctx: SentenceContext,
): Sentence {
	return [
		[
			"End as",
			part(
				"status",
				"Result",
				END_STATUS_LABEL[node.status].toLowerCase(),
				"you",
			),
			"with",
			part(
				"message",
				"Message",
				node.message ? short(node.message, 36) : "no message",
				node.message ? "you" : "default",
			),
		],
		[
			"and a report",
			part(
				"report",
				"Report",
				!node.report
					? "none"
					: node.report.kind === "file"
						? `from ${short(node.report.path, 28)}`
						: "written here",
				setOr(node.report),
			),
		],
	];
}
