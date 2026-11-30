import type { RunLeases } from "../../application/ports";

export function inMemoryRunLeases() {
	const holders = new Map<string, string>();

	const twin = {
		released: [] as { runId: string; names: readonly string[] }[],
		take(runId: string, name: string): boolean {
			const holder = holders.get(name);
			if (holder !== undefined && holder !== runId) return false;
			holders.set(name, runId);
			return true;
		},
		holder(name: string): string | null {
			return holders.get(name) ?? null;
		},

		async release(runId: string, names: readonly string[]) {
			twin.released.push({ runId, names });
			for (const name of names) {
				if (holders.get(name) === runId) holders.delete(name);
			}
		},
	};
	return twin satisfies RunLeases;
}

export type InMemoryRunLeases = ReturnType<typeof inMemoryRunLeases>;
