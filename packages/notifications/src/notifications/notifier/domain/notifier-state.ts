export const DEFAULT_TICK_MS = 15_000;

export const PRUNE_EVERY_MS = 60 * 60_000;

export function createSerialQueue(
	onError: (what: string, error: unknown) => void,
) {
	let queue: Promise<void> = Promise.resolve();
	return {
		enqueue(what: string, job: () => Promise<void>): Promise<void> {
			queue = queue.then(job).catch((error) => onError(what, error));
			return queue;
		},
		idle: () => queue,
	};
}

export type Bundle = { targetId: string; key: string; gates: Set<string> };

export function createBundles() {
	const bundles: Bundle[] = [];
	return {
		add(bundle: Bundle) {
			bundles.push(bundle);
		},
		closed(key: string): Bundle[] {
			const done: Bundle[] = [];
			for (const bundle of [...bundles]) {
				if (!bundle.gates.delete(key) || bundle.gates.size > 0) continue;
				bundles.splice(bundles.indexOf(bundle), 1);
				done.push(bundle);
			}
			return done;
		},
	};
}

export type Bundles = ReturnType<typeof createBundles>;

export function createPruneClock() {
	let prunedAt = Number.NEGATIVE_INFINITY;
	return {
		due(at: number): boolean {
			if (at - prunedAt < PRUNE_EVERY_MS) return false;
			prunedAt = at;
			return true;
		},
	};
}

export type PruneClock = ReturnType<typeof createPruneClock>;
