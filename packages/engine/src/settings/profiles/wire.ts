import { randomUUID } from "node:crypto";
import type { Profile, ProfileSettings } from "@nightshift/flows";
import { now as timeNow } from "@nightshift/time";
import type { ComputerAccess } from "../../access";
import { NIGHT_SHIFT } from "../../contract";
import type { DeviceDocument } from "../../documents";
import { yjsSavedProfiles } from "./adapters/out/yjs-saved-profiles";
import { removeProfile } from "./application/remove-profile";
import { writeProfile } from "./application/write-profile";
import {
	type ProfileView,
	profilesInOrder,
	settingsFor,
} from "./domain/profile-entries";

export type ProfileStore = {
	load(): Promise<void>;
	list(): ProfileView[];
	get(id: string): ProfileView | null;
	byName(name: string): ProfileView | null;
	settingsFor(id: string): ProfileSettings | null;
	save(input: Profile, id?: string): Promise<ProfileView>;
	remove(id: string): Promise<void>;
};

export type Profiles = ProfileStore & {
	removeProfile: ReturnType<typeof removeProfile>;
};

export function wireProfiles(deps: {
	computerAccess: Pick<ComputerAccess, "openComputer">;
	document: DeviceDocument;
	random?: () => string;
}): Profiles {
	const saved = yjsSavedProfiles(deps.document);
	const write = writeProfile({
		saved,
		now: timeNow,
		random: deps.random ?? randomUUID,
	});
	const remove = removeProfile({ computerAccess: deps.computerAccess, saved });
	const list = () => profilesInOrder(saved.read());
	return {
		async load() {},
		list,
		get: (id) => saved.read().get(id) ?? null,
		byName: (name) => list().find((p) => p.name === name) ?? null,
		settingsFor: (id) => settingsFor(saved.read(), id),
		save: (profile, id) =>
			write(id === undefined ? { profile } : { profile, id }),
		remove: (id) => remove(NIGHT_SHIFT, { id }),
		removeProfile: remove,
	};
}
