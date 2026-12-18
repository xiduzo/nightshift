import type { FlowNode } from "@nightshift/flows";
import { cascadeText } from "./do-sentences";
import {
	joined,
	listed,
	minutes,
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

type Deadline = { at?: string; minutes?: number };

function deadlineText(deadline: Deadline | undefined): string {
	if (!deadline) return "no time";
	if (deadline.minutes !== undefined) return minutes(deadline.minutes);
	return deadline.at ?? "no time";
}

export function decisionSentence(
	node: NodeOf<"decision">,
	ctx: SentenceContext,
): Sentence {
	const options = joined(node.options.map((option) => option.name));
	if (node.by === "rule") {
		const [first, ...rest] = node.options;
		const fallback = rest.find((option) => !option.when);
		return [
			[
				"Take",
				part("options", "Options", first?.name ?? "nothing", "you"),
				"when",
				part("rule", "Rule", short(first?.when ?? "always", 36), "you", true),
				", else",
				part(
					"fallback",
					"Fallback option",
					fallback?.name ?? "none",
					setOr(fallback),
				),
			],
			["It reads", readsPart(node, ctx)],
		];
	}
	if (node.by === "model") {
		const { who } = profileText(node.profile, ctx, node.decider ?? "typesafe");
		return [
			[
				part("decider", "Decider", who, setOr(node.profile ?? node.decider)),
				"picks",
				part("options", "Options and their lines", options, "you"),
				"for",
				part("prompt", "Question", short(node.prompt, 40), "you"),
			],
			[
				"It reads",
				readsPart(node, ctx),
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
	const deadline = node.deadline;
	const waitsLong = ctx.look.has(`same-answer:${node.id}`);
	return [
		[
			"Ask",
			part("who", "Who answers", "you", "default"),
			part("urgency", "Urgency", node.urgency ?? "today", setOr(node.urgency)),
			":",
			part("prompt", "Question", short(node.title ?? node.prompt, 40), "you"),
		],
		[
			"Options",
			part("options", "Options and their lines", options, "you"),
			". The brief holds",
			part(
				"brief",
				"Brief",
				listed(
					[
						node.situation ? "situation" : null,
						node.background ? "background" : null,
						node.recommend ? "advice" : null,
					].filter((field): field is string => field !== null),
					"the question only",
				),
				node.situation || node.background || node.recommend ? "you" : "default",
			),
		],
		[
			deadline?.at ? "If nobody answers by" : "If nobody answers in",
			part(
				"deadline",
				"Deadline",
				deadlineText(deadline),
				deadline ? "you" : waitsLong ? "look" : "default",
			),
			"it picks",
			part("then", "Then pick", deadline?.choose ?? "nothing", setOr(deadline)),
			". From the lock screen:",
			part(
				"lock",
				"Lock screen",
				node.lockScreen ? "yes" : "no",
				setOr(node.lockScreen),
			),
		],
	];
}

export function askSentence(
	node: NodeOf<"value">,
	ctx: SentenceContext,
): Sentence {
	return [
		[
			"Ask",
			part("who", "Who answers", "you", "default"),
			"to fill in",
			outputPart(node),
			"for",
			part(
				"prompt",
				"Question",
				short(node.title ?? node.prompt ?? "", 40),
				"you",
			),
		],
		[
			"It reads",
			readsPart(node, ctx),
			node.deadline?.at ? ". If nobody answers by" : ". If nobody answers in",
			part(
				"deadline",
				"Deadline",
				deadlineText(node.deadline),
				setOr(node.deadline),
			),
			"it takes",
			part(
				"default",
				"Default value",
				node.default === undefined
					? "no default"
					: short(JSON.stringify(node.default), 24),
				setOr(node.default),
			),
		],
	];
}
