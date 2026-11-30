import type { JsonValue, ValueNode } from "@nightshift/flows";
import type { StepOutputs } from "../../../../log";
import type { NodeAction } from "../../../context";
import { outputVerdict } from "../../../data";
import type { BodyEnd, StepHandle } from "../../../step";

export type Producer = NodeAction;

export function valueOutputs(
	outcome: string,
	data: JsonValue | null,
	note: string,
	visit: number,
): StepOutputs {
	return { outcome, data, note, visit };
}

export async function endWithValue(
	step: StepHandle,
	node: ValueNode,
	made: unknown,
	note: string,
	extra?: Pick<BodyEnd, "costUsd" | "costSource">,
): Promise<BodyEnd> {
	const verdict = outputVerdict(node, made);
	if (verdict.kind === "broken") {
		return endWithoutValue(step, verdict.message, extra);
	}
	if (verdict.kind === "warning") await step.warn("shape", verdict.message);
	const data = made as JsonValue;
	step.record(null, { type: "value", data, problem: null });
	return {
		kind: "end",
		outcome: "pass",
		outputs: valueOutputs("pass", data, note, step.visit),
		error: null,
		...extra,
	};
}

export function endWithoutValue(
	step: StepHandle,
	why: string,
	extra?: Pick<BodyEnd, "costUsd" | "costSource">,
): BodyEnd {
	step.record(null, { type: "value", data: null, problem: why });
	return {
		kind: "end",
		outcome: "fail",
		outputs: valueOutputs("fail", null, why, step.visit),
		error: null,
		...extra,
	};
}
