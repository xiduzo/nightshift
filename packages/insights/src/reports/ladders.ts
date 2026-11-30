import type { InsightsDb } from "../client";
import { LADDER_KIND, LADDER_RUNGS, usageLadder } from "../schema";
import { asNumber, ratio } from "./numbers";

export type LadderRung = {
	rung: string;
	landings: number;
	share: number | null;
	installs: number;
	costPerLanding: number | null;
};

export type LadderTotals = {
	landings: number;
	installs: number;
	costPerLanding: number | null;
	rungs: LadderRung[];
};

export type Ladders = {
	work: LadderTotals;
	choice: LadderTotals & {
		decided: number;
		unsure: number;
		unsureShare: number | null;
	};
};

type Row = typeof usageLadder.$inferSelect;

function rungIndex(rung: string): number {
	const index = LADDER_RUNGS.indexOf(rung);
	return index === -1 ? LADDER_RUNGS.length : index;
}

function totals(rows: Row[], kind: string): LadderTotals {
	const whole = rows.find((row) => row.kind === kind && row.rung == null);
	const landings = asNumber(whole?.landings);
	return {
		landings,
		installs: asNumber(whole?.installs),
		costPerLanding: ratio(asNumber(whole?.costUsd), asNumber(whole?.costed)),
		rungs: rows
			.flatMap((row) => {
				if (row.kind !== kind || row.rung == null) return [];
				return [
					{
						rung: row.rung,
						landings: asNumber(row.landings),
						share: ratio(asNumber(row.landings), landings),
						installs: asNumber(row.installs),
						costPerLanding: ratio(asNumber(row.costUsd), asNumber(row.costed)),
					},
				];
			})
			.sort((a, b) => rungIndex(a.rung) - rungIndex(b.rung)),
	};
}

export async function ladders(db: InsightsDb): Promise<Ladders> {
	const rows = await db.select().from(usageLadder);
	const choice = rows.find(
		(row) => row.kind === LADDER_KIND.choice && row.rung == null,
	);
	const decided = asNumber(choice?.decided);
	const unsure = asNumber(choice?.unsure);
	return {
		work: totals(rows, LADDER_KIND.work),
		choice: {
			...totals(rows, LADDER_KIND.choice),
			decided,
			unsure,
			unsureShare: ratio(unsure, decided),
		},
	};
}
