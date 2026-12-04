export function oneAtATime() {
	const tails = new Map<string, Promise<unknown>>();
	return function exclusive<T>(
		keys: readonly string[],
		fn: () => Promise<T>,
	): Promise<T> {
		const unique = [...new Set(keys)];
		const before = unique.flatMap((key) => {
			const tail = tails.get(key);
			return tail ? [tail] : [];
		});
		const done = Promise.allSettled(before).then(fn);
		const tail = done.then(
			() => {},
			() => {},
		);
		for (const key of unique) tails.set(key, tail);
		void tail.then(() => {
			for (const key of unique) {
				if (tails.get(key) === tail) tails.delete(key);
			}
		});
		return done;
	};
}
