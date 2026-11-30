import { Refusal } from "@nightshift/refusal";

export const NEEDS_APP = "Open this Gate in Night Shift to answer it.";

export class NeedsApp extends Refusal {
	constructor() {
		super("forbidden", NEEDS_APP);
		this.name = "NeedsApp";
	}
}

export type LockScreenGate = {
	runId: string;
	stepId: string;
	choices: readonly { name: string }[];
	lockScreen: boolean;
	answerPending: boolean;
};

export function lockScreenRefusal(
	open: readonly LockScreenGate[],
	answer: { runId: string; stepId: string; choice: string },
): "gate-closed" | "needs-app" | null {
	const gate = open.find(
		(one) => one.runId === answer.runId && one.stepId === answer.stepId,
	);
	if (!gate || gate.answerPending) return "gate-closed";
	const known = gate.choices.some((choice) => choice.name === answer.choice);
	return gate.lockScreen && known ? null : "needs-app";
}
