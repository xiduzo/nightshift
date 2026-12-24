import { clockTicks, type TickTimer } from "@nightshift/time";

export const DEFAULT_SCHEDULE_TICK_MS = 30_000;

export type ScheduleTick = {
	held(): boolean;
	stopped(): boolean;
};

export type ScheduleTickerDeps = {
	tickMs: number;
	clock(): number;
	timer: TickTimer;
	fire(tick: ScheduleTick): Promise<void>;
};

export type ScheduleTicker = {
	start(signal?: AbortSignal): void;
	stop(): void;
	tick(): Promise<void>;
	hold(): Promise<() => void>;
};

export function createScheduleTicker(deps: ScheduleTickerDeps): ScheduleTicker {
	let running: Promise<void> | null = null;
	let stopTicks: (() => void) | undefined;
	let stopped = false;
	let holds = 0;

	const state: ScheduleTick = {
		held: () => holds > 0,
		stopped: () => stopped,
	};

	function tick(): Promise<void> {
		if (running) return running;
		running = deps
			.fire(state)
			.catch((error) => {
				if (!stopped)
					console.error("[nightshift] The scheduler tick failed:", error);
			})
			.finally(() => {
				running = null;
			});
		return running;
	}

	function stop(): void {
		stopped = true;
		stopTicks?.();
		stopTicks = undefined;
	}

	return {
		start(signal) {
			if (stopped || stopTicks !== undefined) return;
			if (signal?.aborted) {
				stop();
				return;
			}
			signal?.addEventListener("abort", stop, { once: true });
			stopTicks = clockTicks({
				tickMs: deps.tickMs,
				clock: deps.clock,
				timer: deps.timer,
				ring: () => void tick(),
			});
			void tick();
		},
		stop,
		tick,
		async hold() {
			holds++;
			let released = false;
			const release = () => {
				if (released) return;
				released = true;
				holds--;
				if (holds === 0 && stopTicks !== undefined) void tick();
			};
			await running;
			return release;
		},
	};
}
