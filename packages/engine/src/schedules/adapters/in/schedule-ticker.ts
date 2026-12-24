export const DEFAULT_SCHEDULE_TICK_MS = 30_000;
export const SCHEDULE_TICK_MARGIN_MS = 100;

export type ScheduleTick = {
	held(): boolean;
	stopped(): boolean;
};

export type ScheduleTickerDeps = {
	tickMs: number;
	clock(): number;
	timer(ring: () => void, ms: number): () => void;
	fire(tick: ScheduleTick): Promise<void>;
};

export type ScheduleTicker = {
	start(signal?: AbortSignal): void;
	stop(): void;
	tick(): Promise<void>;
	hold(): Promise<() => void>;
};

export function msToNextScheduleTick(now: number, tickMs: number): number {
	const sinceTick = ((now % tickMs) + tickMs) % tickMs;
	return tickMs - sinceTick + Math.min(SCHEDULE_TICK_MARGIN_MS, tickMs / 10);
}

export function createScheduleTicker(deps: ScheduleTickerDeps): ScheduleTicker {
	let running: Promise<void> | null = null;
	let cancel: (() => void) | undefined;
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

	function aim(): void {
		cancel = deps.timer(
			() => {
				if (stopped) return;
				aim();
				void tick();
			},
			msToNextScheduleTick(deps.clock(), deps.tickMs),
		);
	}

	function stop(): void {
		stopped = true;
		cancel?.();
		cancel = undefined;
	}

	return {
		start(signal) {
			if (stopped || cancel !== undefined) return;
			if (signal?.aborted) {
				stop();
				return;
			}
			signal?.addEventListener("abort", stop, { once: true });
			aim();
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
				if (holds === 0 && cancel !== undefined) void tick();
			};
			await running;
			return release;
		},
	};
}
