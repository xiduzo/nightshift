export type RunLeases = {
	release(runId: string, names: readonly string[]): Promise<void>;
};
