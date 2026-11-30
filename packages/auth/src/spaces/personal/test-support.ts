import type { Database } from "@nightshift/db";
import { member, organization, user } from "@nightshift/db/schema";
import { asDate } from "@nightshift/time";
import { memoryDb } from "../../testing/memory-db";
import { drizzleLocalPersonStore } from "./adapters/out/drizzle-local-person-store";
import { drizzlePersonalSpaceStore } from "./adapters/out/drizzle-personal-space-store";
import type { RowBatch } from "./domain/personal-space";

export type PersonalSeed = {
	person(person: {
		id: string;
		name: string;
		email: string;
		role?: string;
	}): Promise<void>;
	space(space: {
		id: string;
		name: string;
		slug: string;
		personal: boolean;
	}): Promise<void>;
	membership(membership: {
		id: string;
		spaceId: string;
		personId: string;
		role: string;
	}): Promise<void>;
};

export function drizzlePersonalSeed(db: Database): PersonalSeed {
	return {
		async person(person) {
			await db.insert(user).values(person);
		},
		async space(space) {
			await db.insert(organization).values({ ...space, createdAt: asDate(0) });
		},
		async membership(row) {
			await db.insert(member).values({
				id: row.id,
				organizationId: row.spaceId,
				userId: row.personId,
				role: row.role,
				createdAt: asDate(0),
			});
		},
	};
}

export async function runBatch(db: Database, rows: RowBatch): Promise<void> {
	await db.batch(rows as unknown as Parameters<Database["batch"]>[0]);
}

export async function personalPorts() {
	const db = await memoryDb();
	const claimed: string[] = [];
	let ids = 0;
	return {
		...drizzlePersonalSeed(db),
		run: (rows: RowBatch) => runBatch(db, rows),
		persons: () =>
			db
				.select({
					id: user.id,
					name: user.name,
					email: user.email,
					role: user.role,
				})
				.from(user),
		spaces: () =>
			db
				.select({
					id: organization.id,
					name: organization.name,
					slug: organization.slug,
					personal: organization.personal,
				})
				.from(organization)
				.orderBy(organization.id),
		members: () =>
			db
				.select({
					id: member.id,
					spaceId: member.organizationId,
					personId: member.userId,
					role: member.role,
				})
				.from(member),
		claimed,
		newId: () => `id-${++ids}`,
		accountName: () => "ada",
		claimHostAdmin: async (request: { personId: string }) => {
			claimed.push(request.personId);
		},
		personalSpaceStore: drizzlePersonalSpaceStore(db),
		localPersonStore: drizzleLocalPersonStore(db),
	};
}
