import type { Database } from "@nightshift/db";
import { notificationDelivery } from "@nightshift/db/schema";
import { asDate, instant, instantOrNull } from "@nightshift/time";
import { and, eq, inArray, lt, not, or } from "drizzle-orm";

export type NoticeKind =
	| "gate-opened"
	| "run-finished"
	| "run-failed"
	| "device-wait"
	| "schedule-missed"
	| "flow-needs-a-look";

export type DeliveryStatus =
	| "sending"
	| "held"
	| "quiet"
	| "sent"
	| "dropped"
	| "withdrawn";

export type Delivery = {
	personId: string;
	key: string;
	kind: NoticeKind;
	spaceId: string;
	runId: string;
	stepId: string | null;
	title: string | null;
	body: string | null;
	status: DeliveryStatus;
	dueAt: number | null;
	sentTo: string[];
	heldFor: string[];
	createdAt: number;
	sentAt: number | null;
	withdrawnAt: number | null;
};

export type Claim = Pick<
	Delivery,
	"personId" | "key" | "kind" | "spaceId" | "runId" | "stepId"
> &
	Partial<Pick<Delivery, "title" | "body">>;

export type DeliveryChange = Partial<
	Pick<
		Delivery,
		"status" | "dueAt" | "sentTo" | "heldFor" | "sentAt" | "withdrawnAt"
	>
>;

const LIVE: DeliveryStatus[] = ["sending", "held", "quiet", "sent"];

export type DeliveryLog = ReturnType<typeof createDeliveryLog>;

export function createDeliveryLog(db: Database) {
	function toDelivery(row: typeof notificationDelivery.$inferSelect): Delivery {
		return {
			personId: row.personId,
			key: row.key,
			kind: row.kind as NoticeKind,
			spaceId: row.spaceId,
			runId: row.runId,
			stepId: row.stepId,
			title: row.title,
			body: row.body,
			status: row.status as DeliveryStatus,
			dueAt: instantOrNull(row.dueAt),
			sentTo: ids(row.sentTo),
			heldFor: ids(row.heldFor),
			createdAt: instant(row.createdAt),
			sentAt: instantOrNull(row.sentAt),
			withdrawnAt: instantOrNull(row.withdrawnAt),
		};
	}

	const date = (ms: number | null | undefined) =>
		ms === undefined ? undefined : ms === null ? null : asDate(ms);

	function columns(change: DeliveryChange) {
		const set: Partial<typeof notificationDelivery.$inferInsert> = {};
		if (change.status !== undefined) set.status = change.status;
		if (change.dueAt !== undefined) set.dueAt = date(change.dueAt);
		if (change.sentTo !== undefined) set.sentTo = JSON.stringify(change.sentTo);
		if (change.heldFor !== undefined)
			set.heldFor = JSON.stringify(change.heldFor);
		if (change.sentAt !== undefined) set.sentAt = date(change.sentAt);
		if (change.withdrawnAt !== undefined)
			set.withdrawnAt = date(change.withdrawnAt);
		return set;
	}

	return {
		async claim(
			claim: Claim,
			change: DeliveryChange & { status: DeliveryStatus },
			now: number,
		): Promise<boolean> {
			const values = {
				...claim,
				title: claim.title ?? null,
				body: claim.body ?? null,
				...columns(change),
				status: change.status,
				createdAt: asDate(now),
			};
			const [added] = await db
				.insert(notificationDelivery)
				.values(values)
				.onConflictDoNothing()
				.returning({ key: notificationDelivery.key });
			if (added) return true;
			const [again] = await db
				.update(notificationDelivery)
				.set({
					...values,
					sentTo: values.sentTo ?? "[]",
					heldFor: values.heldFor ?? "[]",
					sentAt: values.sentAt ?? null,
					withdrawnAt: null,
				})
				.where(
					and(
						eq(notificationDelivery.personId, claim.personId),
						eq(notificationDelivery.key, claim.key),
						eq(notificationDelivery.status, "withdrawn"),
					),
				)
				.returning({ key: notificationDelivery.key });
			return again !== undefined;
		},

		async update(
			personId: string,
			key: string,
			change: DeliveryChange,
		): Promise<void> {
			const set = columns(change);
			if (Object.keys(set).length === 0) return;
			await db
				.update(notificationDelivery)
				.set(set)
				.where(
					and(
						eq(notificationDelivery.personId, personId),
						eq(notificationDelivery.key, key),
					),
				);
		},

		async live(key: string): Promise<Delivery[]> {
			const rows = await db
				.select()
				.from(notificationDelivery)
				.where(
					and(
						eq(notificationDelivery.key, key),
						inArray(notificationDelivery.status, LIVE),
					),
				);
			return rows.map(toDelivery);
		},

		async held(): Promise<Delivery[]> {
			const rows = await db
				.select()
				.from(notificationDelivery)
				.where(eq(notificationDelivery.status, "held"));
			return rows.map(toDelivery);
		},

		async sending(): Promise<Delivery[]> {
			const rows = await db
				.select()
				.from(notificationDelivery)
				.where(eq(notificationDelivery.status, "sending"));
			return rows.map(toDelivery);
		},

		async quiet(): Promise<Delivery[]> {
			const rows = await db
				.select()
				.from(notificationDelivery)
				.where(eq(notificationDelivery.status, "quiet"));
			return rows.map(toDelivery);
		},

		async prune(before: number): Promise<number> {
			const rows = await db
				.delete(notificationDelivery)
				.where(
					and(
						lt(notificationDelivery.createdAt, asDate(before)),
						or(
							not(
								inArray(notificationDelivery.kind, [
									"gate-opened",
									"device-wait",
								]),
							),
							not(inArray(notificationDelivery.status, LIVE)),
						),
					),
				)
				.returning({ key: notificationDelivery.key });
			return rows.length;
		},

		async liveOfKind(kind: NoticeKind): Promise<Delivery[]> {
			const rows = await db
				.select()
				.from(notificationDelivery)
				.where(
					and(
						eq(notificationDelivery.kind, kind),
						inArray(notificationDelivery.status, LIVE),
					),
				);
			return rows.map(toDelivery);
		},
	};
}

function ids(text: string): string[] {
	try {
		const parsed: unknown = JSON.parse(text);
		return Array.isArray(parsed)
			? parsed.filter((id): id is string => typeof id === "string")
			: [];
	} catch {
		return [];
	}
}
