import type { StepRecords } from "../../application/ports";

export function inMemoryStepRecords(): StepRecords & {
	answeredWithFile(stepId: string): void;
} {
	const answered = new Set<string>();
	return {
		answeredWithFile(stepId) {
			answered.add(stepId);
		},
		async answerSteps() {
			return [...answered];
		},
	};
}
