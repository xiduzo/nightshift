export const DEFAULT_CLEANUP_DELAY_MS = 60_000;
export const DEFAULT_CLEANUP_EVERY_MS = 6 * 60 * 60_000;

export function startCleanupJob(options: {
	sweeps: Record<string, () => Promise<unknown>>;
	ready: Promise<unknown>;
	signal: AbortSignal;
	delayMs?: number;
	everyMs?: number;
	swept?: () => void;
}): void {
	const { signal } = options;
	let running = false;
	let first: ReturnType<typeof setTimeout> | undefined;
	let every: ReturnType<typeof setInterval> | undefined;

	async function tick(): Promise<void> {
		if (running || signal.aborted) return;
		running = true;
		try {
			for (const [what, sweep] of Object.entries(options.sweeps)) {
				if (signal.aborted) return;
				try {
					await sweep();
				} catch (error) {
					console.warn(
						`[cleanup] the cleanup of ${what} failed:`,
						error instanceof Error ? error.message : error,
					);
				}
			}
		} finally {
			running = false;
		}
		options.swept?.();
	}

	const stop = () => {
		clearTimeout(first);
		clearInterval(every);
	};
	signal.addEventListener("abort", stop, { once: true });

	options.ready.then(
		() => {
			if (signal.aborted) return;
			first = setTimeout(() => {
				void tick();
				every = setInterval(
					() => void tick(),
					options.everyMs ?? DEFAULT_CLEANUP_EVERY_MS,
				);
				every.unref?.();
			}, options.delayMs ?? DEFAULT_CLEANUP_DELAY_MS);
			first.unref?.();
		},
		() => {},
	);
}
