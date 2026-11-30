import type { Role } from "@nightshift/auth";
import type { RunSummary } from "@nightshift/engine";
import type { OfferCaps } from "../../../contract";
import type {
	DeviceOffer,
	DeviceOfferEntry,
	SpaceOffer,
} from "../domain/offers";

export type DeviceOffers = {
	list(nameOf: (profile: string) => string | null): DeviceOffer[];
	set(entry: DeviceOfferEntry): Promise<void>;
	remove(spaceId: string, profile: string): Promise<void>;
};

/** @filledBy engine/wire */
export type SpaceOffers = {
	list(spaceId: string): Promise<SpaceOffer[]>;
	publish(
		offer: OfferCaps & {
			spaceId: string;
			profile: string;
			profileName: string;
			deviceId: string;
			deviceName: string;
			by: string | null;
		},
	): Promise<void>;
	withdraw(input: {
		spaceId: string;
		profile: string;
		deviceId: string;
		by: string | null;
	}): Promise<void>;
};

/** @filledBy auth */
export type Memberships = {
	spacesOf(
		personId: string,
	): Promise<{ id: string; name: string; personal: boolean; role: Role }[]>;
	roleAllows(role: Role, need: { offer: ("make" | "use")[] }): boolean;
	personNames(ids: readonly string[]): Promise<Map<string, string>>;
	personalSpaceIdBySlug(personId: string): Promise<string | null>;
	personInSpace(spaceId: string, personId: string): Promise<string | null>;
};

/** @filledBy engine/settings */
export type Profiles = {
	get(id: string): { id: string; name: string } | null;
	agent(id: string): { id: string; name: string } | null;
};

/** @filledBy devices/devices */
export type Registry = {
	get(id: string): Promise<{
		id: string;
		ownerId: string;
		platform: string | null;
		lastSeenAt: number | null;
		revokedAt: number | null;
		online: boolean;
	} | null>;
	homePersons(): Promise<string[]>;
};

/** @filledBy devices/links */
export type HostSpaces = {
	hostOf(spaceId: string): Promise<string | null>;
};

/** @filledBy engine/wire */
export type SpaceReads = {
	listRuns(spaceId: string): Promise<
		{
			id: string;
			title: string;
			status: RunSummary["status"];
			device: { id: string };
			startedBy: { id: string; name: string | null } | null;
			createdAt: number;
		}[]
	>;
	listProjects(spaceId: string): Promise<
		{
			id: string;
			name: string;
			clones: {
				deviceId: string;
				deviceName: string | null;
				thisDevice: boolean;
			}[];
		}[]
	>;
	memberName(spaceId: string, personId: string): Promise<string | null>;
};

/** @filledBy devices/wire */
export type OfferAbort = {
	withdrawn(spaceId: string, profile: string): void;
};
