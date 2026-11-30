import type { Wait } from "../../application/ports";

export function inMemoryWait() {
	let hangs = false;
	const twin = {
		waits: [] as number[],
		hang() {
			hangs = true;
		},
		wait(ms: number): Promise<void> {
			twin.waits.push(ms);
			return hangs ? new Promise<void>(() => {}) : Promise.resolve();
		},
	};
	return twin satisfies Wait;
}

export type InMemoryWait = ReturnType<typeof inMemoryWait>;
