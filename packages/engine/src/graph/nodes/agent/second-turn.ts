import { harnessContinuesOrFails } from "@nightshift/agents/harness-facts";
import type { AgentHarnessName } from "@nightshift/agents/types";
import { type AgentNode, typedOutput } from "@nightshift/flows";
import { schemaProblem } from "@nightshift/flows/json-schema";
import type { StepOutputs } from "../../../log";
import type { BodyResult } from "../../step";

export const SECOND_TURN = {
	reportAgain: (problem: string) =>
		`Night Shift could not use your report. ${problem} Send your report again.`,
	noReport: "It found no report that it can read.",
	goOn: "You stopped without a result. Continue, or say what blocks you.",
	sessionEnd: "The agent stopped without a result, so Night Shift ended it.",
} as const;

export type TurnCut = "idle" | "looping";

export type SecondTurn = {
	spentUsd: number;
	output: string | null;
	outputs: StepOutputs;
	asToday: () => BodyResult;
};

export function canTakeSecondTurn(
	harness: AgentHarnessName,
	second: SecondTurn | undefined,
	harnessSessionId: string | null,
): boolean {
	return (
		second === undefined &&
		harnessSessionId !== null &&
		harnessContinuesOrFails(harness)
	);
}

export function agentCanMendData(node: AgentNode): boolean {
	const schema = typedOutput(node)?.schema;
	return schema === undefined || schemaProblem(schema) === null;
}
