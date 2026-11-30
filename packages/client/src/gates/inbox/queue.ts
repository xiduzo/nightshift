import { GATE_URGENCIES, type GateUrgency } from "@nightshift/flows";

import type { OpenGate } from "./types";

export const URGENCY_LABEL: Record<GateUrgency, string> = {
	now: "Now",
	today: "Today",
	later: "When you have time",
};

type Queued = Pick<OpenGate, "urgency" | "deadline" | "openedAt">;

function deadlineOf(gate: Queued): number {
	return gate.deadline?.at ?? Number.POSITIVE_INFINITY;
}

function rankOf(gate: Queued): number {
	return GATE_URGENCIES.indexOf(gate.urgency);
}

export function gateOrder<G extends Queued>(gates: readonly G[]): G[] {
	return [...gates].sort(
		(a, b) =>
			rankOf(a) - rankOf(b) ||
			deadlineOf(a) - deadlineOf(b) ||
			a.openedAt - b.openedAt,
	);
}

export function mayAnswer(
	gate: Pick<OpenGate, "canAnswer" | "answerPending">,
): boolean {
	return gate.canAnswer && !gate.answerPending;
}
