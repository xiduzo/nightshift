import type { AgentNode } from "@nightshift/flows";
import type { StepContext } from "../context";
import { type GuardTrip, LOOP_REPEATS } from "./session-guards";

export function runBudget(
	ctx: Pick<StepContext, "policy" | "settings">,
): number | null {
	return ctx.policy().budgetUsd ?? ctx.settings().budgetUsd ?? null;
}

export function turnLimit(
	ctx: Pick<StepContext, "policy" | "settings">,
	node: AgentNode,
): number | null {
	return (
		node.maxTurns ?? ctx.policy().maxTurns ?? ctx.settings().maxTurns ?? null
	);
}

function usd(amount: number): string {
	return `$${amount.toFixed(2)}`;
}

export function budgetPassed(
	budgetUsd: number,
	spentUsd: number,
	before?: string,
): string {
	const where = before === undefined ? "" : ` before node "${before}"`;
	return `The run spent ${usd(spentUsd)} of its ${usd(budgetUsd)} budget, so it stopped${where}. Resume it to spend up to ${usd(budgetUsd)} more.`;
}

export function guardMessage(trip: GuardTrip): string {
	return trip.kind === "turns"
		? `The agent reached its limit of ${trip.limit} turns, so the step stopped.`
		: `The agent called ${trip.tool} ${LOOP_REPEATS} times in a row with the same input, so the step stopped.`;
}
