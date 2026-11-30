import { member, organization, user } from "@nightshift/db/schema";
import { asDate } from "@nightshift/time";
import { memoryDb } from "../testing/memory-db";
import { drizzleSpaceStore } from "./adapters/out/drizzle-space-store";

export async function spacesPorts() {
	const db = await memoryDb();
	const ensured: string[] = [];
	return {
		ensured,
		ensurePersonalSpace: async (request: { personId: string }) => {
			ensured.push(request.personId);
			return `personal-of-${request.personId}`;
		},
		spaceStore: drizzleSpaceStore(db),
		async join(spaceId: string, personId: string, role: string) {
			const email = `${personId}@x.org`;
			await db.insert(user).values({ id: personId, name: personId, email });
			await db.insert(organization).values({
				id: spaceId,
				name: spaceId,
				slug: spaceId,
				createdAt: asDate(0),
			});
			await db.insert(member).values({
				id: `${personId}@${spaceId}`,
				organizationId: spaceId,
				userId: personId,
				role,
				createdAt: asDate(0),
			});
		},
	};
}
