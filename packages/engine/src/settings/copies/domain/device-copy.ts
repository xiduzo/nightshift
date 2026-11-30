import type { ProfileSettings } from "@nightshift/flows";
import type { DeviceProfile } from "../../../contract";

export type DeviceCopy = {
	deviceId: string;
	name: string | null;
	platform: string | null;
	profiles: DeviceProfile[];
	secrets: { name: string; setAt: number | null }[];
	checkedAt: number | null;
};

export type KnownProfile = ProfileSettings & {
	id: string;
	name: string;
	description?: string | null;
	updatedAt: number;
};

export type DeviceRecord = { copy: DeviceCopy; profiles: KnownProfile[] };

export function withHostName(
	copy: DeviceCopy,
	named: ReadonlyMap<string, string>,
): DeviceCopy {
	return { ...copy, name: copy.name ?? named.get(copy.deviceId) ?? null };
}

export function copiesInOrder(copies: DeviceCopy[]): DeviceCopy[] {
	return copies.sort(
		(a, b) =>
			(a.name ?? "").localeCompare(b.name ?? "") ||
			a.deviceId.localeCompare(b.deviceId),
	);
}

export function knownProfiles(
	profiles: Iterable<KnownProfile>,
): Map<string, { name: string; settings: ProfileSettings }> {
	const known = new Map<string, { name: string; settings: ProfileSettings }>();
	for (const profile of profiles) {
		const {
			id,
			name,
			description: _description,
			updatedAt: _at,
			...settings
		} = profile;
		known.set(id, { name, settings: settings as ProfileSettings });
	}
	return known;
}
