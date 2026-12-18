import type { FlowNode } from "@nightshift/flows";
import { askSentence } from "./decide-sentences";
import { cascadeText } from "./do-sentences";
import {
	listed,
	outputPart,
	part,
	profileText,
	readsPart,
	type Sentence,
	type SentenceContext,
	setOr,
	short,
} from "./sentence-model";

type NodeOf<T extends FlowNode["type"]> = Extract<FlowNode, { type: T }>;

export function valueSentence(
	node: NodeOf<"value">,
	ctx: SentenceContext,
): Sentence {
	if (node.by === "person") return askSentence(node, ctx);
	if (node.by === "model") {
		const { who } = profileText(node.profile, ctx, node.decider ?? "typesafe");
		return [
			[
				part("decider", "Model", who, setOr(node.profile ?? node.decider)),
				"fills",
				outputPart(node),
				"from",
				readsPart(node, ctx),
			],
			[
				"It follows",
				part("prompt", "Instructions", short(node.prompt ?? "", 40), "you"),
				". It climbs",
				part(
					"cascade",
					"Cascade tiers",
					cascadeText(node.cascade, ctx),
					setOr(node.cascade),
				),
			],
		];
	}
	return [
		[
			"From",
			readsPart(node, ctx),
			"keep",
			part(
				"expression",
				"Rule",
				short(node.expression ?? "everything", 36),
				setOr(node.expression),
				true,
			),
		],
		["It gives", outputPart(node)],
	];
}

export function convertSentence(
	node: NodeOf<"convert">,
	_ctx: SentenceContext,
): Sentence {
	return [
		[
			"Turn",
			part("value", "Text it reads", short(node.value, 32), "you", true),
			"from",
			part("from", "From", node.from, "you"),
			"into",
			part("to", "To", node.to, "you"),
		],
		[
			"It keeps",
			part(
				"size",
				"Size limit",
				node.maxBytes === undefined
					? "up to 1 MB"
					: `up to ${Math.round(node.maxBytes / 1024)} KB`,
				setOr(node.maxBytes),
			),
			"and gives",
			outputPart(node),
		],
	];
}

export function sinceSentence(
	node: NodeOf<"since-last-run">,
	_ctx: SentenceContext,
): Sentence {
	const compare = node.compare ?? [];
	return [
		[
			"Of",
			part(
				"items",
				"List it watches",
				short(node.items ?? node.value ?? "nothing", 32),
				setOr(node.items ?? node.value),
				true,
			),
			", by",
			part("key", "Key", node.key ?? "the whole item", setOr(node.key)),
			", find what is",
			part("outcomes", "Outcomes", "new or changed", "default"),
		],
		[
			"Compare",
			part(
				"compare",
				"Compare",
				compare.length ? listed(compare) : "all fields",
				compare.length ? "you" : "default",
			),
			". On the first run",
			part(
				"first",
				"First run",
				node.firstRun === "same" ? "nothing is new" : "everything is new",
				setOr(node.firstRun),
			),
			". Remember per",
			part(
				"scope",
				"Scope",
				node.scope ? short(node.scope, 24) : "nothing",
				setOr(node.scope),
			),
		],
	];
}
