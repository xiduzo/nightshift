export function isTestRun<T extends { test?: unknown }>(
	run: T,
): run is T & { test: NonNullable<T["test"]> } {
	return run.test !== undefined && run.test !== null;
}

export function isUsualRun(run: {
	test?: unknown;
	keptFrom?: { steps: readonly string[] };
}): boolean {
	return !isTestRun(run) && (run.keptFrom?.steps.length ?? 0) === 0;
}
