import { asc } from "drizzle-orm";

import type { InsightsDb } from "../client";
import { usageFlaggedInstall, usageThisWeek } from "../schema";
import { asNumber } from "./numbers";
import { runNumbers } from "./runs";

export type Overview = {
	activeInstallsThisWeek: number;
	daysWithRunsThisWeek: number;
	finishedRuns: number;
	usefulRuns: number;
	usefulRate: number | null;
	costPerUsefulResult: number | null;
	neededYouRate: number | null;
	flaggedInstallIds: string[];
};

export async function overview(db: InsightsDb): Promise<Overview> {
	const [week] = await db.select().from(usageThisWeek);
	const runs = await runNumbers(db);
	const flagged = await db
		.select()
		.from(usageFlaggedInstall)
		.orderBy(asc(usageFlaggedInstall.installId));
	return {
		activeInstallsThisWeek: asNumber(week?.activeInstalls),
		daysWithRunsThisWeek: asNumber(week?.daysWithRuns),
		finishedRuns: runs.finished,
		usefulRuns: runs.useful,
		usefulRate: runs.usefulRate,
		costPerUsefulResult: runs.costPerUsefulResult,
		neededYouRate: runs.neededYouRate,
		flaggedInstallIds: flagged
			.map((row) => row.installId)
			.filter((id): id is string => id != null),
	};
}
