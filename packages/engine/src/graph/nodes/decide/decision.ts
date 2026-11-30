import {
	type DecisionNode,
	type PersonTier,
	personTierIndex,
	renderReadable,
} from "@nightshift/flows";
import {
	type Climb,
	climbBackground,
	climbLines,
	climbRecommendation,
} from "../../cascade";
import {
	endedAtReason,
	type NodeAction,
	type NodeKind,
	onDevice,
	PLAIN_KIND,
	type Requirement,
	type ResumeRules,
	type StepContext,
} from "../../context";
import { RESUME_RULES } from "../../step";
import { type Chooser, decisionOutputs, gateChoices } from "./choosers/chooser";
import { modelChooser } from "./choosers/model";
import {
	decisionBrief,
	type GateAsk,
	gateAskNode,
	personChooser,
} from "./choosers/person";
import { ruleChooser } from "./choosers/rule";
import { climbing } from "./climb";

export function decisionNode(node: DecisionNode, ctx: StepContext): NodeAction {
	if (node.cascade !== undefined) {
		return climbing(node, ctx, {
			person: (climb) => personTierGate(node, climb),
			attempt: (own, climb) => modelChooser(own, ctx, climb),
		});
	}
	return chooserFor(node, ctx);
}

function personTierGate(
	node: DecisionNode,
	{ at, tier }: Climb<PersonTier>,
): GateAsk {
	const recommend = climbRecommendation(at.trail);
	return {
		question: (tctx) =>
			climbQuestion(renderReadable(node.prompt, tctx), at.trail),
		choices: gateChoices(node),
		deadline: tier.deadline,
		brief: decisionBrief(node, tier, {
			background: climbBackground(at.trail),
			...(recommend ? { recommend } : {}),
		}),
	};
}

function climbQuestion(
	prompt: string,
	trail: Parameters<typeof climbLines>[0],
): string {
	if (trail.length === 0) return prompt;
	return `${prompt}\n\nThe models were not sure enough:\n${climbLines(trail)}`;
}

function asksAtTheTop(node: DecisionNode): PersonTier | null {
	const index = personTierIndex(node);
	return index === null ? null : (node.cascade?.[index] as PersonTier);
}

function chooserFor(node: DecisionNode, ctx: StepContext): Chooser {
	switch (node.by) {
		case "person":
			return personChooser(node, ctx);
		case "rule":
			return ruleChooser(node, ctx);
		case "model":
			return modelChooser(node, ctx);
	}
}

export const modelDecisionsHaveDecider: Requirement<DecisionNode> = (
	nodes,
	has,
) =>
	!has.decider && nodes.some((n) => n.by === "model")
		? `The flow has a Decision node decided by a model, but no decider is configured${onDevice(has)}.`
		: null;

function decisionRules(node: DecisionNode): ResumeRules {
	switch (node.by) {
		case "person":
			return RESUME_RULES.gate;
		case "rule":
			return RESUME_RULES.fresh;
		case "model":
			return RESUME_RULES.model;
	}
}

export const DECISION: NodeKind<DecisionNode> = {
	...PLAIN_KIND,
	type: "decision",
	make: decisionNode,
	works: (node) => (node.by === "model" ? "device" : null),
	resumeRules: decisionRules,
	aux: (node) =>
		node.by === "model"
			? asksAtTheTop(node)
				? [{ kind: "wait" }, { kind: "ask", make: gateAskNode }]
				: [{ kind: "wait" }]
			: node.by === "person"
				? [{ kind: "ask", make: gateAskNode }]
				: [],
	endSentence: (node, outcome) =>
		outcome === "pass" ? null : endedAtReason(node, outcome),
	timeBudget: (node) => ({
		timeoutMinutes: node.by === "person" ? undefined : node.timeoutMinutes,
		idleMinutes: undefined,
	}),
	cutShortOutputs: (open, _node, outcome) =>
		decisionOutputs(outcome, "", open.visit),
	requirements: [modelDecisionsHaveDecider],
};
