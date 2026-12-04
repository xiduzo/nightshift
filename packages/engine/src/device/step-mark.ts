export const STEP_MARK_ENV = "NS_STEP_ID";

export type StepMarks = {
	mark(pid: number, stepId: string): () => void;
	stepOf(pid: number): string | null;
};

export function stepMark(
	step: { stepId: string } | undefined,
): Record<string, string> {
	return step ? { [STEP_MARK_ENV]: step.stepId } : {};
}

export function createStepMarks(): StepMarks {
	const marked = new Map<number, string>();
	return {
		mark(pid, stepId) {
			marked.set(pid, stepId);
			return () => {
				if (marked.get(pid) === stepId) marked.delete(pid);
			};
		},
		stepOf: (pid) => marked.get(pid) ?? null,
	};
}
