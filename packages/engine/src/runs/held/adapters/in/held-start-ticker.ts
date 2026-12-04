export const HELD_START_TICK_MS = 30_000;

export type HeldStartTicker = {
	start(signal: AbortSignal): void;
	tick(): Promise<void>;
};

export function createHeldStartTicker(deps: {
	tickMs: number;
	release(request: {
		stopped(): boolean;
	}): Promise<{ holdId: string; cause: unknown }[]>;
}): HeldStartTicker {
	let running: Promise<void> | null = null;
	let stopped = false;

	function tick(): Promise<void> {
		if (running) return running;
		running = deps
			.release({ stopped: () => stopped })
			.then((failures) => {
				for (const { holdId, cause } of failures) {
					console.error(`[held-starts] ${holdId} did not start a run`, cause);
				}
			})
			.catch((error) => {
				if (!stopped) console.error("[held-starts] The tick failed:", error);
			})
			.finally(() => {
				running = null;
			});
		return running;
	}

	return {
		start(signal) {
			if (stopped || signal.aborted) return;
			const timer = setInterval(() => void tick(), deps.tickMs);
			(timer as { unref?: () => void }).unref?.();
			signal.addEventListener(
				"abort",
				() => {
					stopped = true;
					clearInterval(timer);
				},
				{ once: true },
			);
			void tick();
		},
		tick,
	};
}
