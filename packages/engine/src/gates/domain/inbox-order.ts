export const INBOX_KEEP_MS = 90 * 24 * 60 * 60_000;

export const INBOX_SIGNED_OUT = "Sign in to see the Gates that wait for you.";

type Answered = { closedAt: number; runId: string; stepId: string };

export function answeredOrder<G extends Answered>(gates: readonly G[]): G[] {
	return [...gates].sort(
		(a, b) =>
			b.closedAt - a.closedAt ||
			a.runId.localeCompare(b.runId) ||
			a.stepId.localeCompare(b.stepId),
	);
}
