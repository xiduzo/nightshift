import {
	ASK_ANSWER,
	type JsonValue,
	type PersonTier,
	personTierIndex,
	renderTemplate,
	type ValueNode,
} from "@nightshift/flows";
import { dataProblem } from "@nightshift/flows/json-schema";
import { type Climb, climbBackground, climbLines } from "../../cascade";
import {
	type NodeAction,
	type NodeKind,
	onDevice,
	PLAIN_KIND,
	type Requirement,
	type StepContext,
} from "../../context";
import type { CascadeTry } from "../../state";
import { RESUME_RULES } from "../../step";
import { climbing, type GateAsk } from "../decide";

import { modelProducer } from "./producers/model";
import { askAnswerNode, askGate, personProducer } from "./producers/person";
import type { Producer } from "./producers/producer";
import { ruleProducer } from "./producers/rule";

export function valueNode(node: ValueNode, ctx: StepContext): NodeAction {
	if (node.cascade !== undefined) {
		return climbing(node, ctx, {
			person: (climb) => personTierAsk(node, ctx, climb),
			attempt: (own, climb) => modelProducer(own, ctx, climb),
		});
	}
	return producerFor(node, ctx);
}

function personTierAsk(
	node: ValueNode,
	ctx: StepContext,
	{ at, tier }: Climb<PersonTier>,
): GateAsk {
	const best = bestAnswer(node, at.trail);
	const { deadline } = tier;
	return askGate(node, ctx, {
		question: (tctx) => {
			const prompt = renderTemplate(node.prompt ?? "", tctx);
			return at.trail.length === 0
				? prompt
				: `${prompt}\n\nThe models did not make a value that holds:\n${climbLines(at.trail)}`;
		},
		...(best !== undefined ? { prefill: best } : {}),
		...(deadline
			? {
					deadline: { ...deadline, choose: ASK_ANSWER },
					...(deadline.choose === "accept" &&
					best !== undefined &&
					dataProblem(node.output, best) === null
						? { default: best }
						: {}),
				}
			: {}),
		brief: tier,
		known: { background: climbBackground(at.trail) },
	});
}

export function bestAnswer(
	node: ValueNode,
	trail: readonly CascadeTry[],
): JsonValue | undefined {
	const answers = trail
		.map((done) => done.data)
		.filter((data): data is JsonValue => data !== undefined)
		.reverse();
	return (
		answers.find((data) => dataProblem(node.output, data) === null) ??
		answers[0]
	);
}

function producerFor(node: ValueNode, ctx: StepContext): Producer {
	switch (node.by) {
		case "rule":
			return ruleProducer(node, ctx);
		case "model":
			return modelProducer(node, ctx);
		case "person":
			return personProducer(node, ctx);
	}
}

export const modelValuesHaveDecider: Requirement<ValueNode> = (nodes, has) =>
	!has.decider?.values && nodes.some((n) => n.by === "model")
		? `The flow has a Value node made by a model, but no decider is configured${onDevice(has)}.`
		: null;

export const VALUE: NodeKind<ValueNode> = {
	...PLAIN_KIND,
	type: "value",
	make: valueNode,
	works: (node) => (node.by === "model" ? "device" : null),
	resumeRules: (node) =>
		node.by === "model"
			? RESUME_RULES.model
			: node.by === "person"
				? RESUME_RULES.gate
				: RESUME_RULES.fresh,
	aux: (node) =>
		node.by === "model"
			? personTierIndex(node) !== null
				? [{ kind: "wait" }, { kind: "ask", make: askAnswerNode }]
				: [{ kind: "wait" }]
			: node.by === "person"
				? [{ kind: "ask", make: askAnswerNode }]
				: [],
	timeBudget: (node) => ({
		timeoutMinutes: node.by === "person" ? undefined : node.timeoutMinutes,
		idleMinutes: undefined,
	}),
	requirements: [modelValuesHaveDecider],
};
