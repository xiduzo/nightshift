import type { SavedConnections } from "../../application/ports";
import {
	type ConnectionEntry,
	readConnections,
} from "../../domain/saved-connection";

export function inMemorySavedConnections(
	initial: Iterable<[string, unknown]> = [],
) {
	const entries = new Map<string, unknown>(initial);
	const writes: { name: string; entry: ConnectionEntry | null }[] = [];
	const twin = {
		read: () => readConnections(entries.entries()),
		async write(name: string, entry: ConnectionEntry) {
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
	return twin satisfies SavedConnections;
}
