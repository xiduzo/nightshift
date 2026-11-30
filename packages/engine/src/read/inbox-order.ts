import type { OpenGate } from "./views";

type Ordered = Pick<OpenGate, "openedAt" | "runId" | "stepId">;

export function inboxOrder<G extends Ordered>(gates: readonly G[]): G[] {
	return [...gates].sort(
		(a, b) =>
			a.openedAt - b.openedAt ||
			a.runId.localeCompare(b.runId) ||
			a.stepId.localeCompare(b.stepId),
	);
}
