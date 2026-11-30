import {
	type AnswerFile,
	answerFilesProblem,
	type JsonValue,
	optionProblem,
} from "@nightshift/flows";
import { RunRefusal, type RunStatus, whyNot } from "../../run-status";

export const NO_GATE = "This run does not wait at a Gate.";
export const NOT_THE_GATE = "That step is not the open Gate of this run.";
export const ANSWER_ON_ITS_WAY =
	"An answer to this Gate is already on its way to the device that runs it.";
export const GATE_GONE = "This Gate does not wait anymore.";

export class GateClosedError extends RunRefusal {
	constructor(message: string) {
		super("gate-closed", message);
		this.name = "GateClosedError";
	}
}

export type Choice = { name: string; needsNote?: true };

export type GatedRun<Form> = {
	status: RunStatus;
	gate: {
		stepId: string;
		choices: readonly Choice[];
		form: Form | null;
	} | null;
};

export type GateAnswer = {
	stepId: string;
	choice: string;
	note?: string;
	data?: JsonValue;
	files?: readonly AnswerFile[];
};

export function closedWhy(
	run: GatedRun<unknown>,
	stepId: string,
): string | null {
	const why = whyNot("answer", run.status, true);
	if (why !== null || !run.gate) return why ?? NO_GATE;
	return run.gate.stepId === stepId ? null : NOT_THE_GATE;
}

export function refuseAnswer<Form>(
	run: GatedRun<Form>,
	answer: GateAnswer,
	askProblem: (form: Form, data: unknown) => string | null,
): void {
	const closed = closedWhy(run, answer.stepId);
	if (closed !== null || !run.gate)
		throw new GateClosedError(closed ?? NO_GATE);
	const { choices, form } = run.gate;
	const problem = optionProblem(choices, answer.choice);
	if (problem !== null) throw new RunRefusal("invalid-answer", problem);
	const picked = choices.find((c) => c.name === answer.choice);
	if (picked?.needsNote && (answer.note ?? "").trim() === "") {
		throw new RunRefusal(
			"invalid-answer",
			`Write a note to choose "${answer.choice}". The agent continues with it.`,
		);
	}
	if (form !== null) {
		const wrong = askProblem(form, answer.data);
		if (wrong !== null) throw new RunRefusal("invalid-answer", wrong);
	}
	const tooMany = answerFilesProblem(answer.files ?? []);
	if (tooMany !== null) throw new RunRefusal("invalid-answer", tooMany);
}
