import type { Workplaces } from "../../application/ports";

export function inMemoryWorkplaces() {
	const folders = new Set<string>();
	const files = new Set<string>();
	const twin = {
		asked: [] as string[],
		folder(path: string) {
			folders.add(path);
		},
		file(path: string) {
			files.add(path);
		},
		async there(path: string) {
			twin.asked.push(path);
			return folders.has(path);
		},
	};
	return twin satisfies Workplaces;
}

export type InMemoryWorkplaces = ReturnType<typeof inMemoryWorkplaces>;
