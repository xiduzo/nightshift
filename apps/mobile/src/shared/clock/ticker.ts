import { now as clockNow } from "@nightshift/client";

export type Ticker = {
	now(): number;
	subscribe(listener: () => void): () => void;
	tick(): void;
};

type Clock = {
	now(): number;
	every(run: () => void, ms: number): () => void;
};

const SYSTEM_CLOCK: Clock = {
	now: clockNow,
	every(run, ms) {
		const timer = setInterval(run, ms);
		return () => clearInterval(timer);
	},
};

export function createTicker(everyMs: number, clock = SYSTEM_CLOCK): Ticker {
	let now = clock.now();
	let stop: (() => void) | null = null;
	const listeners = new Set<() => void>();

	function tick() {
		now = clock.now();
		for (const listener of listeners) listener();
	}

	return {
		now() {
			if (stop === null && clock.now() - now >= everyMs) now = clock.now();
			return now;
		},
		subscribe(listener) {
			listeners.add(listener);
			if (stop === null) {
				stop = clock.every(tick, everyMs);
				if (clock.now() - now >= everyMs) tick();
			}
			return () => {
				listeners.delete(listener);
				if (listeners.size === 0 && stop !== null) {
					stop();
					stop = null;
				}
			};
		},
		tick() {
			if (listeners.size > 0) tick();
		},
	};
}
