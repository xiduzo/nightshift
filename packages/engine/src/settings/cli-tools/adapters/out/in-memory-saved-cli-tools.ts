import type { SavedCliTools } from "../../application/ports";
import { type CliToolEntry, readCliTools } from "../../domain/cli-tool";

export function inMemorySavedCliTools(
	initial: Iterable<[string, unknown]> = [],
) {
	const entries = new Map<string, unknown>(initial);
	const writes: { name: string; entry: CliToolEntry | null }[] = [];
	const twin = {
		read: () => readCliTools(entries.entries()),
		async write(name: string, entry: CliToolEntry) {
			writes.push({ name, entry });
			entries.set(name, entry);
		},
		async remove(name: string) {
			writes.push({ name, entry: null });
			entries.delete(name);
		},
		put(name: string, value: unknown) {
			entries.set(name, value);
		},
		writes,
	};
	return twin satisfies SavedCliTools;
}
