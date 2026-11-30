import { wireSpaces } from "@nightshift/auth";
import type { Database } from "@nightshift/db";
import { hostLink, hostSpace } from "@nightshift/db/schema";
import { asDate, instantOrNull } from "@nightshift/time";
import { and, asc, desc, eq, inArray, isNull, or } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { ListedSpace } from "../contract";
import type { HostLink } from "./host-links";
import {
	type HostSpaceMembership,
	hostSpaceChanges,
} from "./host-spaces-changes";

export type HostSpaces = ReturnType<typeof createHostSpaces>;

export type HostSpaceRef = { id: string; name: string; personal: boolean };

export type SpaceKeeper = {
	hostId: string;
	link: Pick<HostLink, "name" | "personId" | "role" | "revokedAt"> | null;
};

export function createHostSpaces(db: Database) {
	return {
		async update(
			host: { id: string; name: string },
			spaces: readonly ListedSpace[],
			personId: string,
		): Promise<void> {
			const bound = wireSpaces({ db });
			const ownPersonal = await bound.personal.findPersonalSpace({
				personId,
			});
			const own = new Set<string>();
			const memberships = new Map<string, HostSpaceMembership>();
			for (const space of spaces) {
				if (await bound.hasSpace({ spaceId: space.id })) own.add(space.id);
				const membership = await bound.members.findMembership({
					spaceId: space.id,
					personId,
				});
				if (membership) memberships.set(space.id, membership);
			}
			const kept = await db
				.select({
					spaceId: hostSpace.spaceId,
					hostId: hostSpace.hostId,
					name: hostSpace.name,
					role: hostSpace.role,
					personal: hostSpace.personal,
					leftAt: hostSpace.leftAt,
				})
				.from(hostSpace)
				.where(
					or(
						eq(hostSpace.hostId, host.id),
						inArray(
							hostSpace.spaceId,
							spaces.map((s) => s.id),
						),
					),
				);
			const changes = hostSpaceChanges({
				host,
				listed: spaces,
				kept: kept.map(({ leftAt, ...row }) => ({
					...row,
					left: leftAt !== null,
				})),
				own,
				memberships,
				ownPersonal,
			});
			for (const change of changes) {
				if (change.kind === "leave") {
					await bound.members.removeMemberships({
						spaceIds: change.spaceIds,
						personId,
					});
					await db
						.update(hostSpace)
						.set({ leftAt: asDate(), updatedAt: asDate() })
						.where(inArray(hostSpace.spaceId, change.spaceIds));
					continue;
				}
				const { spaceId, hostId, name, role, personal } = change.space;
				const row = { spaceId, hostId, name, role, personal, leftAt: null };
				await db
					.insert(hostSpace)
					.values(row)
					.onConflictDoUpdate({
						target: hostSpace.spaceId,
						set: { ...row, updatedAt: asDate() },
					});
				await bound.mirrorHostSpace({ id: spaceId, name });
				const { membership } = change;
				if (membership?.kind === "add") {
					await bound.members.addMembership({ spaceId, personId, role });
				} else if (membership?.kind === "role") {
					const membershipId =
						membership.membershipId ??
						(await bound.members.findMembership({ spaceId, personId }))?.id;
					if (membershipId) {
						await bound.members.setMembershipRole({ membershipId, role });
					}
				}
			}
		},

		async hostOf(spaceId: string): Promise<string | null> {
			const [row] = await db
				.select({ hostId: hostSpace.hostId })
				.from(hostSpace)
				.where(and(eq(hostSpace.spaceId, spaceId), isNull(hostSpace.leftAt)));
			return row?.hostId ?? null;
		},

		keeper: (spaceId: string) => keeperOf(db, spaceId),

		named(spaceId: string, name: string): BatchItem<"sqlite"> {
			return db
				.update(hostSpace)
				.set({ name, updatedAt: asDate() })
				.where(eq(hostSpace.spaceId, spaceId));
		},

		async listed(hostId: string): Promise<HostSpaceRef[]> {
			return db
				.select({
					id: hostSpace.spaceId,
					name: hostSpace.name,
					personal: hostSpace.personal,
				})
				.from(hostSpace)
				.where(and(eq(hostSpace.hostId, hostId), isNull(hostSpace.leftAt)))
				.orderBy(desc(hostSpace.personal), asc(hostSpace.name));
		},

		async ofHost(hostId: string): Promise<string[]> {
			const rows = await db
				.select({ spaceId: hostSpace.spaceId })
				.from(hostSpace)
				.where(and(eq(hostSpace.hostId, hostId), isNull(hostSpace.leftAt)));
			return rows.map((r) => r.spaceId);
		},
	};
}

export async function personInSpace<P extends string | null>(
	db: Database,
	spaceId: string,
	personId: P,
): Promise<string | P> {
	return (await personOnHost(db, spaceId)) ?? personId;
}

export async function personOnHost(
	db: Database,
	spaceId: string,
): Promise<string | null> {
	return (await keeperOf(db, spaceId))?.link?.personId ?? null;
}

export async function keptByHomeHost(
	db: Database,
	spaceId: string,
): Promise<boolean> {
	return (await keeperOf(db, spaceId))?.link?.role === "home";
}

async function keeperOf(
	db: Database,
	spaceId: string,
): Promise<SpaceKeeper | null> {
	const [row] = await db
		.select({
			hostId: hostSpace.hostId,
			name: hostLink.name,
			personId: hostLink.personId,
			role: hostLink.role,
			revokedAt: hostLink.revokedAt,
		})
		.from(hostSpace)
		.leftJoin(hostLink, eq(hostLink.hostId, hostSpace.hostId))
		.where(and(eq(hostSpace.spaceId, spaceId), isNull(hostSpace.leftAt)));
	if (!row) return null;
	const { hostId, name, personId, role, revokedAt } = row;
	return {
		hostId,
		link:
			name !== null && personId !== null && role !== null
				? { name, personId, role, revokedAt: instantOrNull(revokedAt) }
				: null,
	};
}
