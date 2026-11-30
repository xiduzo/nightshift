import type { Role } from "@nightshift/auth";

/** @filledBy engine/wire */
export type EnginePlaces = {
	spaceOf(projectId: string): Promise<string | null>;
	runPlace(
		runId: string,
	): Promise<{ walkerId: string; spaceId: string; projectId: string } | null>;
};

/** @filledBy devices/links */
export type KeeperSpaces = {
	hostOf(spaceId: string): Promise<string | null>;
};

/** @filledBy auth */
export type Members = {
	roleIn(personId: string, spaceId: string): Promise<Role | null>;
	names(personIds: readonly string[]): Promise<Map<string, string>>;
};

/** @filledBy auth */
export type RoleRules = {
	savesFlows(role: Role): boolean;
	refusalWords(): string;
};

/** @filledBy devices/work */
export type PlacedSteps = {
	placed(
		deviceId: string,
		run: { spaceId: string; projectId: string; runId: string },
	): boolean;
};

/** @filledBy devices/wire */
export type SpaceOffers = {
	offersInto(deviceId: string, spaceId: string): Promise<boolean>;
};
