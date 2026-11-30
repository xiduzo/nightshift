import {
	isAgentProfile,
	type Profile,
	type ProfileSettings,
	profileSchema,
	profileSettingsSchema,
} from "@nightshift/flows";
import { z } from "zod";
import type { DeviceProfile } from "../../../contract";

export type ProfileView = Profile & { id: string; updatedAt: number };

export type ProfileEntry = {
	name: string;
	description: string | null;
	settings: ProfileSettings;
	updatedAt: number;
};

const entrySchema = z.object({
	name: z.string(),
	description: z.string().nullable(),
	settings: z.unknown(),
	updatedAt: z.number(),
});

export function profileIdOf(random: string): string {
	return `p-${random}`;
}

export function readProfiles(
	entries: Iterable<[string, unknown]>,
): Map<string, ProfileView> {
	const out = new Map<string, ProfileView>();
	for (const [id, value] of entries) {
		const entry = entrySchema.safeParse(value);
		if (!entry.success) continue;
		const parsed = profileSettingsSchema.safeParse(entry.data.settings);
		if (!parsed.success) continue;
		out.set(id, {
			...parsed.data,
			id,
			name: entry.data.name,
			...(entry.data.description
				? { description: entry.data.description }
				: {}),
			updatedAt: entry.data.updatedAt,
		});
	}
	return out;
}

export function profilesInOrder(
	profiles: ReadonlyMap<string, ProfileView>,
): ProfileView[] {
	return [...profiles.values()].sort(
		(a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
	);
}

export function settingsFor(
	profiles: ReadonlyMap<string, ProfileView>,
	id: string,
): ProfileSettings | null {
	const found = profiles.get(id);
	return found ? settingsOf(found) : null;
}

export function settingsOf(profile: ProfileView): ProfileSettings {
	const {
		id: _id,
		name: _name,
		description: _description,
		updatedAt: _at,
		...settings
	} = profile;
	return settings;
}

export function profileSave(
	input: Profile,
	id: string,
	now: () => number,
): { entry: ProfileEntry; view: ProfileView } {
	const { name, description, ...settings } = profileSchema.parse(input);
	const at = now();
	return {
		entry: {
			name,
			description: description || null,
			settings,
			updatedAt: at,
		},
		view: {
			...settings,
			id,
			name,
			...(description ? { description } : {}),
			updatedAt: at,
		},
	};
}

export function profileChoice(profile: ProfileView): DeviceProfile {
	if (!isAgentProfile(profile)) {
		return { id: profile.id, name: profile.name, kind: "model" };
	}
	return {
		id: profile.id,
		name: profile.name,
		kind: "agent",
		permissionMode: profile.permissionMode,
	};
}
