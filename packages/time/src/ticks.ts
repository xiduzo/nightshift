export const TICK_MARGIN_MS = 100;

export type TickTimer = (ring: () => void, ms: number) => () => void;

export type ClockTicksDeps = {
	tickMs: number;
	clock(): number;
	timer: TickTimer;
	ring(): void;
};

export function msToNextTick(now: number, tickMs: number): number {
	const sinceTick = ((now % tickMs) + tickMs) % tickMs;
	return tickMs - sinceTick + Math.min(TICK_MARGIN_MS, tickMs / 10);
}

export function clockTicks(deps: ClockTicksDeps): () => void {
	let cancel: (() => void) | undefined;
	let stopped = false;

	function aim(): void {
		cancel = deps.timer(
			() => {
				if (stopped) return;
				aim();
				deps.ring();
			},
			msToNextTick(deps.clock(), deps.tickMs),
		);
	}

	aim();
	return () => {
		stopped = true;
		cancel?.();
		cancel = undefined;
	};
}

export const idleTimer: TickTimer = (ring, ms) => {
	const timer = setTimeout(ring, ms);
	(timer as { unref?: () => void }).unref?.();
	return () => clearTimeout(timer);
};
