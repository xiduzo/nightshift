export function pause(ms: number, signal?: AbortSignal): Promise<void> {
	return new Promise((resolve) => {
		if (signal?.aborted) return resolve();
		const timer = setTimeout(done, ms);
		function done() {
			clearTimeout(timer);
			signal?.removeEventListener("abort", done);
			resolve();
		}
		signal?.addEventListener("abort", done, { once: true });
	});
}

export type Backoff = {
	next(): number;
	reset(): void;
};

export function backoff(policy: {
	firstMs: number;
	maxMs: number;
	random?: () => number;
}): Backoff {
	const random = policy.random ?? Math.random;
	let failures = 0;
	return {
		next() {
			const ms = Math.min(policy.maxMs, policy.firstMs * 2 ** failures);
			failures++;
			return Math.round(ms / 2 + (ms / 2) * random());
		},
		reset() {
			failures = 0;
		},
	};
}
