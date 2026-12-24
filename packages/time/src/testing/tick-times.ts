export function tickTimes(startedAt: number) {
	let now = startedAt;
	let pending: { ring(): void; at: number }[] = [];
	const waits: number[] = [];

	function next(): { ring(): void; at: number } | null {
		return pending.toSorted((a, b) => a.at - b.at)[0] ?? null;
	}

	function ringNext(): void {
		const timer = next();
		if (!timer) throw new Error("No timer waits.");
		pending = pending.filter((other) => other !== timer);
		timer.ring();
	}

	return {
		clock: () => now,
		timer(ring: () => void, ms: number): () => void {
			const timer = { ring, at: now + ms };
			waits.push(ms);
			pending.push(timer);
			return () => {
				pending = pending.filter((other) => other !== timer);
			};
		},
		waits,
		timers: () => pending.length,
		set(at: number): void {
			now = at;
		},
		async runTo(at: number, looked: () => Promise<void>): Promise<void> {
			await looked();
			for (let timer = next(); timer && timer.at <= at; timer = next()) {
				now = Math.max(now, timer.at);
				ringNext();
				await looked();
			}
			now = Math.max(now, at);
		},
		async ringEarly(ms: number, looked: () => Promise<void>): Promise<void> {
			await looked();
			const timer = next();
			if (!timer) throw new Error("No timer waits.");
			now = timer.at - ms;
			ringNext();
			await looked();
		},
	};
}
