import type { Database } from "@nightshift/db";
import { member, organization, user } from "@nightshift/db/schema";
import { asDate } from "@nightshift/time";
import { and, eq } from "drizzle-orm";

export async function joinSpace(
	db: Database,
	spaceId: string,
	personId: string,
	role = "member",
): Promise<void> {
	await db
		.insert(user)
		.values({
			id: personId,
			name: personId,
			email: `${personId}@members.test`,
		})
		.onConflictDoNothing();
	await db
		.insert(organization)
		.values({ id: spaceId, name: spaceId, slug: spaceId, createdAt: asDate() })
		.onConflictDoNothing();
	const [joined] = await db
		.select({ id: member.id })
		.from(member)
		.where(and(eq(member.organizationId, spaceId), eq(member.userId, personId)))
		.limit(1);
	if (joined) return;
	await db.insert(member).values({
		id: `member-${spaceId}-${personId}`,
		organizationId: spaceId,
		userId: personId,
		role,
		createdAt: asDate(),
	});
}
