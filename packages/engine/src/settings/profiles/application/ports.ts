import type { ProfileEntry, ProfileView } from "../domain/profile-entries";

export type SavedProfiles = {
	read(): ReadonlyMap<string, ProfileView>;
	write(id: string, entry: ProfileEntry): Promise<void>;
	remove(id: string): Promise<void>;
};
