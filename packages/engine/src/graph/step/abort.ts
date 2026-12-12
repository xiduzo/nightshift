import type { FlowNode } from "@nightshift/flows";
import type { StepOutputs } from "../../log";
import { OUTRUN_ERROR } from "../../read";
import type { StepContext } from "../context";
import type { StepEnd } from "../route";
import type { AbortReason } from "./step-handle";

export function budgetError(
	reason: "timeout" | "idle",
	minutes: number | undefined,
): string {
	return reason === "timeout"
		? `The step ran past its time budget of ${minutes} min.`
		: `The agent showed no activity for ${minutes} min, so the step stopped.`;
}

export function abortEnd(
	ctx: StepContext,
	node: FlowNode,
	signal: AbortSignal,
	outputs: StepOutputs,
): Pick<StepEnd, "outputs" | "error"> & {
	outcome: "error" | "fail" | "stopped";
} {
	const reason = signal.reason as AbortReason | undefined;
	const budget = () => ctx.kindOf(node).timeBudget(node, ctx.policy());
	if (reason === "timeout") {
		return {
			outcome: "error",
			outputs: { ...outputs, outcome: "error" },
			error: budgetError(reason, budget().timeoutMinutes),
		};
	}
	if (reason === "idle") {
		return {
			outcome: "fail",
			outputs: { ...outputs, outcome: "fail" },
			error: [
				budgetError(reason, budget().idleMinutes),
				haltMessages.get(signal),
			]
				.filter(Boolean)
				.join(" "),
		};
	}
	if (reason === "budget" || reason === "turns" || reason === "looping") {
		return {
			outcome: "fail",
			outputs: { ...outputs, outcome: "fail" },
			error: haltMessages.get(signal) ?? null,
		};
	}
	return {
		outcome: "stopped",
		outputs: { ...outputs, outcome: "stopped" },
		error: reason === "outrun" ? OUTRUN_ERROR : null,
	};
}

export function callStopped(signal: AbortSignal): boolean {
	const reason = signal.reason as AbortReason | undefined;
	return (
		signal.aborted &&
		(reason === "outrun" || reason === "timeout" || reason === "cut")
	);
}

export class CallCut extends Error {
	constructor() {
		super("The Call step around this flow stopped.");
		this.name = "CallCut";
	}
}

export const haltMessages = new WeakMap<AbortSignal, string>();
