export function isTestRun<T extends { test?: unknown }>(
	run: T,
): run is T & { test: NonNullable<T["test"]> } {
	return run.test !== undefined && run.test !== null;
}
