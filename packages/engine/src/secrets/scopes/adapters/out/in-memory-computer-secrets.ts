import type { ComputerSecrets } from "../../application/ports";

export function inMemoryComputerSecrets(
	initial: Iterable<[string, string]> = [],
) {
	const values = new Map<string, string>(initial);
	const twin = {
		get: async (name: string) => values.get(name) ?? null,
		async set(name: string, value: string) {
			values.set(name, value);
		},
		async delete(name: string) {
			values.delete(name);
		},
		values,
	};
	return twin satisfies ComputerSecrets;
}
