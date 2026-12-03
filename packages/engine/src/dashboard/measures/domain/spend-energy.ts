import { isTestRun } from "../../../run-status";
import type { RunIn } from "./runs";
import type { CleanerCount, SpendEnergy, UsualPlace } from "./spend-types";
import { hasEnded, spreadOf } from "./stats";

export const USUAL_PERIODS = 3;
const USUAL_MIN_PERIODS = 2;
const COSTLY_FACTOR = 2;
const COSTLY_MIN_RUNS = 5;

type Placed = { run: RunIn; day: number };

export function energyOf(runs: readonly RunIn[]): number | null {
	let wh = 0;
	let known = 0;
	for (const run of runs) {
		if (run.energy == null) continue;
		wh += run.energy.wh;
		known++;
	}
	return known === 0 ? null : wh;
}

export function cleanerOf(runs: readonly RunIn[]): CleanerCount | null {
	const placed = runs.filter((run) => run.hour !== undefined);
	if (placed.length === 0) return null;
	return {
		in: placed.filter((run) => run.hour?.cleaner).length,
		of: placed.length,
	};
}

export function usualPlace(
	total: number,
	earlier: readonly (number | null)[],
): UsualPlace | null {
	const known = earlier.filter((wh): wh is number => wh !== null);
	if (known.length < USUAL_MIN_PERIODS) return null;
	const low = Math.min(...known);
	const high = Math.max(...known);
	return {
		low,
		high,
		periods: known.length,
		place: total > high ? "above" : total < low ? "below" : "within",
	};
}

export function energySaved(
	kind: "unfinished" | "nothing" | "costly",
	runs: readonly RunIn[],
	finished: readonly RunIn[],
): number | null {
	if (kind !== "costly") return energyOf(runs);
	const usual = spreadOf(
		finished.flatMap((run) => (run.energy == null ? [] : [run.energy.wh])),
	);
	if (!usual || usual.count < COSTLY_MIN_RUNS) return null;
	const extra = runs.flatMap((run) =>
		run.energy == null || run.energy.wh <= usual.median * COSTLY_FACTOR
			? []
			: [run.energy.wh - usual.median],
	);
	return extra.length === 0 ? null : extra.reduce((sum, wh) => sum + wh, 0);
}

export function waitsToTry(inRange: readonly Placed[]): SpendEnergy["waits"] {
	const byFlow = new Map<string, RunIn[]>();
	for (const { run } of inRange) {
		if (
			run.flowName === null ||
			run.trigger.kind !== "schedule" ||
			run.hour === undefined ||
			isTestRun(run) ||
			!hasEnded(run)
		) {
			continue;
		}
		const key = `${run.projectId}\n${run.flowName}`;
		byFlow.set(key, [...(byFlow.get(key) ?? []), run]);
	}
	return [...byFlow.values()]
		.flatMap((runs) => {
			const first = runs[0];
			const outside = runs.filter((run) => run.hour?.cleaner === false);
			if (!first?.flowName || outside.length === 0) return [];
			return [
				{
					key: `${first.projectId}/${first.flowName}`,
					projectId: first.projectId,
					flow: first.flowName,
					outside: outside.length,
					of: runs.length,
					energyWh: energyOf(outside),
				},
			];
		})
		.sort((a, b) => b.outside - a.outside || a.key.localeCompare(b.key));
}

export function spendEnergy(
	inRange: readonly Placed[],
	all: readonly Placed[],
	earlierPeriods: readonly { from: number; to: number }[],
): SpendEnergy {
	const runs = inRange.map(({ run }) => run);
	const wh = energyOf(runs);
	const earlier = earlierPeriods.map(({ from, to }) =>
		energyOf(
			all.filter(({ day }) => day >= from && day < to).map(({ run }) => run),
		),
	);
	return {
		wh,
		measuredWh: runs.reduce(
			(sum, run) => sum + (run.energy?.measuredWh ?? 0),
			0,
		),
		known: runs.filter((run) => run.energy != null).length,
		cleaner: cleanerOf(runs),
		usual: wh === null ? null : usualPlace(wh, earlier),
		waits: waitsToTry(inRange),
	};
}
