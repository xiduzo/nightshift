export const STEP_MARK_ENV = "NS_STEP_ID";

const marked = new Map<number, string>();

export function stepMark(
	step: { stepId: string } | undefined,
): Record<string, string> {
	return step ? { [STEP_MARK_ENV]: step.stepId } : {};
}

export function markProcess(pid: number, stepId: string): () => void {
	marked.set(pid, stepId);
	return () => {
		if (marked.get(pid) === stepId) marked.delete(pid);
	};
}

export function markedStep(pid: number): string | null {
	return marked.get(pid) ?? null;
}
