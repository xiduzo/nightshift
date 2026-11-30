import type { Profile } from "@nightshift/flows";
import {
	type ProfileView,
	profileIdOf,
	profileSave,
} from "../domain/profile-entries";
import type { SavedProfiles } from "./ports";

export type WriteProfilePorts = {
	saved: Pick<SavedProfiles, "write">;
	now: () => number;
	random: () => string;
};

export type WriteProfile = { profile: Profile; id?: string };

export const writeProfile =
	(ports: WriteProfilePorts) =>
	async (request: WriteProfile): Promise<ProfileView> => {
		const id = request.id ?? profileIdOf(ports.random());
		const { entry, view } = profileSave(request.profile, id, ports.now);
		await ports.saved.write(id, entry);
		return view;
	};
