import type { StepRecords } from "../../application/ports";

export function inMemoryStepRecords(): StepRecords & {
	copyStarted(stepId: string, tree: string): void;
	answeredWithFile(stepId: string): void;
} {
	const trees = new Map<string, string>();
	const answered = new Set<string>();
	return {
		copyStarted(stepId, tree) {
			trees.set(stepId, tree);
		},
		answeredWithFile(stepId) {
			answered.add(stepId);
		},
		async copyStart({ stepId }) {
			return trees.get(stepId) ?? null;
		},
		async answerSteps() {
			return [...answered];
		},
	};
}
