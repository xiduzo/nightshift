import { Refusal } from "@nightshift/refusal";

export const START_HOLD_WORDS = {
	held: "Night Shift moves the projects of this Space now. Try again in a minute.",
} as const;

export type StartHolds = ReturnType<typeof createStartHolds>;

export type WhenHeld = "refuse" | "wait";

export function createStartHolds() {
	const held = new Map<string, number>();
	const starting = new Map<string, Set<Promise<unknown>>>();
	const freed = new Map<string, { promise: Promise<void>; free(): void }>();

	function whenFree(spaceId: string): Promise<void> {
		let found = freed.get(spaceId);
		if (!found) {
			let free = () => {};
			const promise = new Promise<void>((resolve) => {
				free = resolve;
			});
			found = { promise, free };
			freed.set(spaceId, found);
		}
		return found.promise;
	}

	return {
		async start<T>(
			spaceId: string,
			work: () => Promise<T>,
			whenHeld: WhenHeld = "refuse",
		): Promise<T> {
			while ((held.get(spaceId) ?? 0) > 0) {
				if (whenHeld === "refuse") {
					throw new Refusal("unavailable", START_HOLD_WORDS.held);
				}
				await whenFree(spaceId);
			}
			const task = work();
			const tasks = starting.get(spaceId) ?? new Set<Promise<unknown>>();
			starting.set(spaceId, tasks);
			tasks.add(task);
			try {
				return await task;
			} finally {
				tasks.delete(task);
				if (tasks.size === 0) starting.delete(spaceId);
			}
		},

		async hold(spaceId: string): Promise<() => void> {
			held.set(spaceId, (held.get(spaceId) ?? 0) + 1);
			let released = false;
			const release = () => {
				if (released) return;
				released = true;
				const left = (held.get(spaceId) ?? 1) - 1;
				if (left > 0) {
					held.set(spaceId, left);
					return;
				}
				held.delete(spaceId);
				freed.get(spaceId)?.free();
				freed.delete(spaceId);
			};
			await Promise.allSettled([...(starting.get(spaceId) ?? [])]);
			return release;
		},
	};
}
