import { asc } from "drizzle-orm";

import type { InsightsDb } from "../client";
import { usageCohort, usageDaysPerWeek, usageWeek } from "../schema";
import { asNumber, asNumberOrNull, ratio } from "./numbers";

export type Retention = {
	weeks: {
		week: string;
		activeInstalls: number;
		installsWithRuns: number;
		days: number;
		daysPerInstall: number | null;
	}[];
	daysPerWeek: number | null;
	week4Retention: number | null;
	cohorts: {
		week: string;
		size: number;
		retainedWeek4: number | null;
	}[];
};

export async function retention(db: InsightsDb): Promise<Retention> {
	const weeks = await db.select().from(usageWeek).orderBy(asc(usageWeek.week));
	const cohorts = await db
		.select()
		.from(usageCohort)
		.orderBy(asc(usageCohort.week));
	const [pace] = await db.select().from(usageDaysPerWeek);
	let matureSize = 0;
	let matureRetained = 0;
	let anyMature = false;
	const cohortRows = cohorts.map((row) => {
		const size = asNumber(row.size);
		const retained = asNumber(row.retainedWeek4);
		if (row.mature) {
			anyMature = true;
			matureSize += size;
			matureRetained += retained;
		}
		return {
			week: row.week,
			size,
			retainedWeek4: row.mature ? retained : null,
		};
	});
	return {
		weeks: weeks.map((row) => {
			const installsWithRuns = asNumber(row.installsWithRuns);
			const days = asNumber(row.days);
			return {
				week: row.week,
				activeInstalls: asNumber(row.activeInstalls),
				installsWithRuns,
				days,
				daysPerInstall: ratio(days, installsWithRuns),
			};
		}),
		daysPerWeek: asNumberOrNull(pace?.daysPerWeek),
		week4Retention: anyMature ? ratio(matureRetained, matureSize) : null,
		cohorts: cohortRows,
	};
}
