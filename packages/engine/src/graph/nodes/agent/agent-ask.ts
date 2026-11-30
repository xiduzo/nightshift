import { Command } from "@langchain/langgraph";
import type { AgentNode } from "@nightshift/flows";
import type { GateChoice, StepOutputs } from "../../../log";
import {
	DEFAULT_RESUME_PROMPT,
	type NodeAction,
	type StepContext,
} from "../../context";
import { gateNode, openAgain, route } from "../../route";
import type { PendingGate } from "../../state";
import { beginStep, scoreGate } from "../../step";

import { answerRetryGate } from "../decide";

export function agentAskNode(node: AgentNode, ctx: StepContext): NodeAction {
	return gateNode(node, ctx, {
		async answer(pending, answer, state, config) {
			if (pending.climb) {
				return answerRetryGate(ctx, node, pending, answer, state, config);
			}
			if (answer?.kind !== "gate") return openAgain(node, pending);
			const begun = await beginStep(ctx, node, state, config, {
				kind: "continue",
				stepId: pending.stepId,
				quiet: true,
			});
			if (begun.kind === "parked") return begun.command;
			const step = begun.step;
			const note = answer.note?.trim() ?? "";
			step.record(null, {
				type: "gate-resolved",
				choice: answer.choice,
				note,
			});
			if (answer.choice !== ASK_ANSWER) {
				const end = await step.end(
					"fail",
					{ ...askOutputs(pending), outcome: "fail", note },
					null,
				);
				await scoreGate(ctx, step.stepId, answer);
				return route(ctx, state, node, end, config);
			}
			await scoreGate(ctx, step.stepId, answer);
			step.leaveOpen();
			const asked: PendingGate = {
				...pending,
				answer: note === "" ? DEFAULT_RESUME_PROMPT : note,
			};
			return new Command({ update: { pending: asked }, goto: node.id });
		},
	});
}

const ASK_ANSWER = "answer";
const ASK_STOP = "stop";

export const ASK_CHOICES: readonly GateChoice[] = [
	{
		name: ASK_ANSWER,
		description: "Send your note to the agent. It continues where it stopped.",
		color: "green",
		needsNote: true,
	},
	{
		name: ASK_STOP,
		description: "End this step as failed.",
		color: "red",
	},
];

function askOutputs(pending: PendingGate): StepOutputs {
	return (pending.outputs ?? { visit: pending.visit }) as StepOutputs;
}
