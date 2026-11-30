import type { InsightsDb } from "../client";
import { usageRunTotals } from "../schema";
import { asNumber, ratio } from "./numbers";

export type RunNumbers = {
	runs: number;
	finished: number;
	answered: number;
	useful: number;
	usefulRate: number | null;
	costPerUsefulResult: number | null;
	neededYouRate: number | null;
};

export async function runNumbers(db: InsightsDb): Promise<RunNumbers> {
	const [row] = await db.select().from(usageRunTotals);
	const useful = asNumber(row?.useful);
	const answered = asNumber(row?.answered);
	return {
		runs: asNumber(row?.runs),
		finished: asNumber(row?.finished),
		answered,
		useful,
		usefulRate: ratio(useful, answered),
		costPerUsefulResult: ratio(asNumber(row?.costUsd), useful),
		neededYouRate: ratio(
			asNumber(row?.neededYou),
			asNumber(row?.reportedNeededYou),
		),
	};
}
