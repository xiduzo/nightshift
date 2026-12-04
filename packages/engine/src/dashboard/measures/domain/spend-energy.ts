import { isTestRun } from "../../../run-status";
import {
	type CleanerCount,
	cleanerCount,
	costlyLimit,
	shareOf,
	USUAL_MIN_PERIODS,
	usualEnergy,
	usualPlace,
} from "./energy-compare";
import type { RunIn } from "./runs";
import type { SpendEnergy } from "./spend-types";
import { hasEnded } from "./stats";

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
	return cleanerCount(runs.map((run) => run.hour?.cleaner));
}

export function energySaved(
	kind: "unfinished" | "nothing" | "costly",
	runs: readonly RunIn[],
	finished: readonly RunIn[],
): number | null {
	if (kind !== "costly") return energyOf(runs);
	const usual = usualEnergy(finished.map((run) => run.energy?.wh));
	const limit = costlyLimit(usual);
	if (usual === null || limit === null) return null;
	const extra = runs.flatMap((run) =>
		run.energy == null || run.energy.wh <= limit
			? []
			: [run.energy.wh - usual.median],
	);
	return extra.length === 0 ? null : extra.reduce((sum, wh) => sum + wh, 0);
}

function waitsToTry(
	inRange: readonly Placed[],
	total: number | null,
): SpendEnergy["waits"] {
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
			const energyWh = energyOf(outside);
			return [
				{
					key: `${first.projectId}/${first.flowName}`,
					projectId: first.projectId,
					flow: first.flowName,
					outside: outside.length,
					of: runs.length,
					energyWh,
					energyShare: shareOf(energyWh, total),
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
		usualNeeds: USUAL_MIN_PERIODS,
		waits: waitsToTry(inRange, wh),
	};
}
