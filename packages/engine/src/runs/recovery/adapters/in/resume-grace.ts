export type ResumeGraceDeps = {
	graceMs: number;
	signal?: AbortSignal;
	resume(runId: string): Promise<void>;
};

export type ResumeGrace = {
	keep(runIds: readonly string[]): void;
	arm(): void;
};

export function resumeGrace(deps: ResumeGraceDeps): ResumeGrace {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let kept: string[] = [];
	deps.signal?.addEventListener("abort", () => clearTimeout(timer), {
		once: true,
	});
	return {
		keep(runIds) {
			kept = [...runIds];
		},
		arm() {
			const runs = kept;
			kept = [];
			if (runs.length === 0 || deps.signal?.aborted) return;
			timer = setTimeout(() => {
				for (const runId of runs) void deps.resume(runId);
			}, deps.graceMs);
			timer.unref?.();
		},
	};
}
