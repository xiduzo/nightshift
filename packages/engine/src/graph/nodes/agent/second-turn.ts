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
	goOn: "You stopped without a result. Continue, and end with your report. If something blocks you, send no report and say what blocks you.",
	stillNoReport: (said: string) =>
		said === ""
			? "It got one more turn and gave no report."
			: `It got one more turn and gave no report. It said: ${said}`,
	sessionEnd: "The agent stopped without a result, so Night Shift ended it.",
} as const;

const SAID_LIMIT = 300;

export function saidIn(outputs: StepOutputs): string {
	const text =
		typeof outputs.output === "string"
			? outputs.output.replace(/\s+/g, " ").trim()
			: "";
	return text.length > SAID_LIMIT ? `${text.slice(0, SAID_LIMIT - 1)}…` : text;
}

export type TurnCut = "idle" | "looping";

export type SecondTurn = {
	after: TurnCut | "report";
	spentUsd: number;
	output: string | null;
	outputs: StepOutputs;
	asToday: (later?: StepOutputs) => BodyResult;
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
