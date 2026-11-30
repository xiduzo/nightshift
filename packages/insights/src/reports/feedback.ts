import { asc } from "drizzle-orm";

import type { InsightsDb } from "../client";
import {
	usageFlaggedInstall,
	usageGates,
	usagePullRequestTotals,
	usagePullRequestWeek,
} from "../schema";
import { asNumber, asNumberOrNull, ratio } from "./numbers";
import { runNumbers } from "./runs";

export type Feedback = {
	finished: number;
	answered: number;
	useful: number;
	usefulRate: number | null;
	costPerUsefulResult: number | null;
	gates: {
		byPerson: number;
		byDeadline: number;
		medianWaitSeconds: number | null;
		phone: number;
		desktop: number;
		web: number;
		lockScreen: number;
		other: number;
	};
	pullRequests: {
		merged: number;
		closed: number;
		revertedWithin7Days: number;
		revertedRate: number | null;
		byInstallWeek: {
			installId: string;
			week: string;
			merged: number;
			closed: number;
			revertedWithin7Days: number;
			flagged: boolean;
		}[];
	};
};

export async function feedback(db: InsightsDb): Promise<Feedback> {
	const runs = await runNumbers(db);
	const [pulls] = await db.select().from(usagePullRequestTotals);
	const [gates] = await db.select().from(usageGates);
	const weeks = await db
		.select()
		.from(usagePullRequestWeek)
		.orderBy(
			asc(usagePullRequestWeek.week),
			asc(usagePullRequestWeek.installId),
		);
	const flagged = new Set(
		(await db.select().from(usageFlaggedInstall)).map((row) => row.installId),
	);
	const merged = asNumber(pulls?.merged);
	const revertedWithin7Days = asNumber(pulls?.revertedWithin7Days);
	const web = asNumber(gates?.web);
	const lockScreen = asNumber(gates?.lockScreen);
	return {
		finished: runs.finished,
		answered: runs.answered,
		useful: runs.useful,
		usefulRate: runs.usefulRate,
		costPerUsefulResult: runs.costPerUsefulResult,
		gates: {
			byPerson: asNumber(gates?.byPerson),
			byDeadline: asNumber(gates?.byDeadline),
			medianWaitSeconds: asNumberOrNull(gates?.medianWaitSeconds),
			phone: asNumber(gates?.phone),
			desktop: web + lockScreen,
			web,
			lockScreen,
			other: asNumber(gates?.other),
		},
		pullRequests: {
			merged,
			closed: asNumber(pulls?.closed),
			revertedWithin7Days,
			revertedRate: ratio(revertedWithin7Days, merged),
			byInstallWeek: weeks.flatMap((row) => {
				if (!row.installId || !row.week) return [];
				return [
					{
						installId: row.installId,
						week: row.week,
						merged: asNumber(row.merged),
						closed: asNumber(row.closed),
						revertedWithin7Days: asNumber(row.revertedWithin7Days),
						flagged: flagged.has(row.installId),
					},
				];
			}),
		},
	};
}
