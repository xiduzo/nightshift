import type { SavedProfiles } from "../../application/ports";
import { type ProfileEntry, readProfiles } from "../../domain/profile-entries";

export function inMemorySavedProfiles(
	initial: Iterable<[string, unknown]> = [],
) {
	const entries = new Map<string, unknown>(initial);
	const writes: { id: string; entry: ProfileEntry | null }[] = [];
	const twin = {
		read: () => readProfiles(entries.entries()),
		async write(id: string, entry: ProfileEntry) {
			writes.push({ id, entry });
			entries.set(id, entry);
		},
		async remove(id: string) {
			writes.push({ id, entry: null });
			entries.delete(id);
		},
		put(id: string, value: unknown) {
			entries.set(id, value);
		},
		writes,
	};
	return twin satisfies SavedProfiles;
}
