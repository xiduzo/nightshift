export type MeterTicker = { start(signal: AbortSignal): void };

export function createMeterTicker(deps: {
	tickMs: number;
	meter(request: { rootPid: number; wattsPerCore: number }): Promise<void>;
	wattsPerCore(): number;
}): MeterTicker {
	const tick = () =>
		deps
			.meter({ rootPid: process.pid, wattsPerCore: deps.wattsPerCore() })
			.catch((error) =>
				console.error("[energy] reading this computer failed", error),
			);
	return {
		start(signal) {
			if (signal.aborted) return;
			const timer = setInterval(tick, deps.tickMs);
			(timer as { unref?: () => void }).unref?.();
			signal.addEventListener("abort", () => clearInterval(timer), {
				once: true,
			});
		},
	};
}
