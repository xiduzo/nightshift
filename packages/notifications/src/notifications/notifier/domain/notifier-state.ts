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

export function createSendLanes(
	onError: (what: string, error: unknown) => void,
) {
	let together: Promise<void> = Promise.resolve();
	const lanes = new Map<string, Promise<void>>();
	return {
		send(key: string, what: string, job: () => Promise<void>): void {
			const next = (lanes.get(key) ?? together)
				.then(job)
				.catch((error) => onError(what, error));
			lanes.set(key, next);
			void next.then(() => {
				if (lanes.get(key) === next) lanes.delete(key);
			});
		},
		alone(what: string, job: () => Promise<void>): void {
			const before = Promise.all([together, ...lanes.values()]);
			lanes.clear();
			together = before.then(job).catch((error) => onError(what, error));
		},
		async idle(): Promise<void> {
			for (;;) {
				const last = together;
				await Promise.all([last, ...lanes.values()]);
				if (last === together && lanes.size === 0) return;
			}
		},
	};
}

export type SendLanes = ReturnType<typeof createSendLanes>;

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
