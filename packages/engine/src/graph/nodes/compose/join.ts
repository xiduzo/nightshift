import { Command } from "@langchain/langgraph";
import type { JoinNode, JsonValue } from "@nightshift/flows";
import { fanOutOf, placeOf } from "../../branches";
import {
	endedAtReason,
	type NodeAction,
	type NodeKind,
	PLAIN_KIND,
	type StepContext,
} from "../../context";
import type { JoinRound, RunStateValues } from "../../state";
import { RESUME_RULES, runStep } from "../../step";

export function joinNode(node: JoinNode, ctx: StepContext): NodeAction {
	return async (state, config) => {
		const round = state.joins?.[node.id];
		const arrived = round ? ready(ctx, node, round) : null;
		if (!round || round.closed || !arrived) return new Command({});
		return runStep(ctx, node, state, config, {
			rules: RESUME_RULES.fresh,
			update: {
				joins: { [node.id]: { ...round, closed: true } },
			},
			async body(step) {
				return {
					kind: "end",
					outcome: "done",
					outputs: { visit: step.visit, data: dataOf(state, arrived) },
					error: null,
				};
			},
			outputs: (step) => ({ visit: step.visit, data: null }),
		});
	};
}

function ready(
	ctx: StepContext,
	node: JoinNode,
	round: JoinRound,
): JoinRound["arrived"] | null {
	const fanOut = fanOutOf(ctx.flow, node.id);
	if (!fanOut) return null;
	const counted = round.arrived.filter(
		(a) => placeOf(ctx.flow, a.from)?.fanOut === fanOut,
	);
	if (node.wait === "first") {
		const [earliest] = [...counted].sort((a, b) => a.at - b.at);
		return earliest ? [earliest] : null;
	}
	const branches = new Set(
		counted.map((a) => placeOf(ctx.flow, a.from)?.branch),
	);
	return fanOut.branches.every((branch) => branches.has(branch))
		? counted
		: null;
}

function dataOf(
	state: RunStateValues,
	arrived: JoinRound["arrived"],
): Record<string, JsonValue> {
	const data: Record<string, JsonValue> = {};
	for (const { from } of arrived) {
		data[from] = (state.nodes[from]?.data as JsonValue | undefined) ?? null;
	}
	return data;
}

export const JOIN: NodeKind<JoinNode> = {
	...PLAIN_KIND,
	type: "join",
	make: joinNode,
	resumeRules: () => RESUME_RULES.fresh,
	endSentence: (node, outcome) =>
		outcome === "done" ? null : endedAtReason(node, outcome),
};
