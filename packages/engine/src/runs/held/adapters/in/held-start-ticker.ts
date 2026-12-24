import { clockTicks, type TickTimer } from "@nightshift/time";

export const HELD_START_TICK_MS = 30_000;

export type HeldStartTicker = {
	start(signal: AbortSignal): void;
	tick(): Promise<void>;
};

export function createHeldStartTicker(deps: {
	tickMs: number;
	clock(): number;
	timer: TickTimer;
	move(request: { stopped(): boolean }): Promise<void>;
	release(request: {
		stopped(): boolean;
	}): Promise<{ holdId: string; cause: unknown }[]>;
}): HeldStartTicker {
	let running: Promise<void> | null = null;
	let stopped = false;

	function tick(): Promise<void> {
		if (running) return running;
		const request = { stopped: () => stopped };
		running = deps
			.move(request)
			.catch((error) => {
				if (!stopped) console.error("[held-starts] The move failed:", error);
			})
			.then(() => deps.release(request))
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
			const stopTicks = clockTicks({
				tickMs: deps.tickMs,
				clock: deps.clock,
				timer: deps.timer,
				ring: () => void tick(),
			});
			signal.addEventListener(
				"abort",
				() => {
					stopped = true;
					stopTicks();
				},
				{ once: true },
			);
			void tick();
		},
		tick,
	};
}
