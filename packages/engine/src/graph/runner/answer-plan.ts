import type { RunState } from "../../log";
import type { ResumeValue } from "../state";
import { type Interrupt, resumeEach, type ThreadSnapshot } from "./thread";
import type { Intent } from "./turn";

export const CONTINUED = "This Gate has its answer. The run continues with it.";
export const GATE_GONE = "This Gate does not wait anymore.";

export type AnswerPlan =
	| { kind: "refuse"; words: string }
	| { kind: "drive-on" }
	| { kind: "pre-drive" }
	| {
			kind: "resume";
			value: ResumeValue;
			each?: Record<string, ResumeValue>;
	  };

export type GateAnswer = Omit<Extract<Intent, { kind: "answer" }>, "kind">;

export function planAnswer(
	snapshot: Pick<ThreadSnapshot, "state" | "answered">,
	run: RunState,
	answer: GateAnswer,
	options: { afterPreDrive: true },
): Exclude<AnswerPlan, { kind: "drive-on" | "pre-drive" }>;
export function planAnswer(
	snapshot: Pick<ThreadSnapshot, "state" | "answered">,
	run: RunState,
	answer: GateAnswer,
	options: { afterPreDrive: false },
): AnswerPlan;
export function planAnswer(
	snapshot: Pick<ThreadSnapshot, "state" | "answered">,
	run: RunState,
	answer: GateAnswer,
	{ afterPreDrive }: { afterPreDrive: boolean },
): AnswerPlan {
	const { stepId } = answer;
	const isThis = ({ value }: Interrupt) =>
		value.kind === "gate" && value.stepId === stepId;
	const at = snapshot.state;
	if (afterPreDrive) {
		if (at.kind !== "interrupted" || !at.interrupts.some(isThis)) {
			const step = run.steps.get(stepId);
			const answered = (step?.gateWaits.at(-1)?.answeredBy ?? null) !== null;
			return { kind: "refuse", words: answered ? CONTINUED : GATE_GONE };
		}
	} else {
		if (snapshot.answered.some(isThis)) return { kind: "drive-on" };
		if (
			(at.kind === "interrupted" && !at.interrupts.some(isThis)) ||
			at.kind === "pending"
		) {
			return { kind: "pre-drive" };
		}
	}
	const { choice, note, byDeadline, data, via } = answer;
	const value: ResumeValue = {
		kind: "gate",
		choice,
		note,
		...(byDeadline ? { byDeadline } : {}),
		...(data !== undefined ? { data } : {}),
		...(via ? { via } : {}),
	};
	const mine = at.kind === "interrupted" ? at.interrupts.find(isThis) : null;
	const each =
		resumeEach(at, (parked) =>
			parked.kind === "gate" && parked.stepId === stepId ? value : null,
		) ?? (mine && run.gates.length > 1 ? { [mine.id]: value } : null);
	return { kind: "resume", value, ...(each ? { each } : {}) };
}
