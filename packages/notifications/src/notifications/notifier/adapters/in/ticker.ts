export type TickerOptions = {
	everyMs: number;
	stopped(): boolean;
	tick(): void;
};

export function startTicker(options: TickerOptions): () => void {
	const timer = setInterval(() => {
		if (!options.stopped()) options.tick();
	}, options.everyMs);
	return () => clearInterval(timer);
}
