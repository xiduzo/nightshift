import type { Database } from "@nightshift/db";
import { drizzleSpaceStore } from "./adapters/out/drizzle-space-store";
import { findActiveSpace } from "./application/find-active-space";
import type { SpaceStore } from "./application/ports";
import { type Members, wireMembers } from "./members";
import { type Personal, wirePersonal } from "./personal";
import type { Role } from "./roles";

export type SpacesDeps = {
	db: Database;
};

export type Space = Awaited<ReturnType<SpaceStore["spacesOf"]>>[number];

export type Spaces = {
	members: Members;
	personal: Personal;
	listSpaces: (request: { personId: string }) => Promise<Space[]>;
	findRole: (request: {
		personId: string;
		spaceId: string;
	}) => Promise<Role | null>;
	findActiveSpace: ReturnType<typeof findActiveSpace>;
	hasSpace: (request: { spaceId: string }) => Promise<boolean>;
	listSpaceIds: () => Promise<string[]>;
	mirrorHostSpace: SpaceStore["mirror"];
};

export function wireSpaces(deps: SpacesDeps): Spaces {
	const members = wireMembers({ db: deps.db });
	const personal = wirePersonal({
		db: deps.db,
		claimHostAdmin: members.claimHostAdmin,
	});
	const ports = {
		ensurePersonalSpace: personal.ensurePersonalSpace,
		spaceStore: drizzleSpaceStore(deps.db),
	};
	return {
		members,
		personal,
		listSpaces: ({ personId }) => ports.spaceStore.spacesOf(personId),
		findRole: ({ personId, spaceId }) =>
			ports.spaceStore.roleOf(personId, spaceId),
		findActiveSpace: findActiveSpace(ports),
		hasSpace: ({ spaceId }) => ports.spaceStore.exists(spaceId),
		listSpaceIds: () => ports.spaceStore.ids(),
		mirrorHostSpace: (space) => ports.spaceStore.mirror(space),
	};
}
