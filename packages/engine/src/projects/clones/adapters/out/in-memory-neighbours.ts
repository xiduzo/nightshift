import type { KnownSpaces } from "../../application/ports";

export function inMemoryKnownSpaces(spaces: readonly string[] = []) {
	const known = new Set(spaces);
	const twin = {
		known,
		exists: async (spaceId: string) => known.has(spaceId),
	};
	return twin satisfies KnownSpaces;
}
