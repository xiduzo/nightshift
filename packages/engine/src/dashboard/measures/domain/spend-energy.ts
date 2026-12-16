import { isTestRun } from "../../../run-status";
import {
	type CleanerCount,
	cleanerCount,
	costlyLimit,
	usualEnergy,
} from "./energy-compare";
import type { RunIn } from "./runs";
import type { SpendEnergy } from "./spend-types";
import { hasEnded } from "./stats";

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

function waitsToTry(runs: readonly RunIn[]): SpendEnergy["waits"] {
	const byFlow = new Map<string, RunIn[]>();
	for (const run of runs) {
		if (
			run.flowName === null ||
			run.trigger.kind === "manual" ||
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
		.flatMap((ofFlow) => {
			const first = ofFlow[0];
			const outside = ofFlow.filter((run) => run.hour?.cleaner === false);
			if (!first?.flowName || outside.length === 0) return [];
			return [
				{
					key: `${first.projectId}/${first.flowName}`,
					projectId: first.projectId,
					flow: first.flowName,
					outside: outside.length,
					of: ofFlow.length,
				},
			];
		})
		.sort((a, b) => b.outside - a.outside || a.key.localeCompare(b.key));
}

export function measuredOf(runs: readonly RunIn[]): number {
	return runs.reduce((sum, run) => sum + (run.energy?.measuredWh ?? 0), 0);
}

export function spendEnergy(runs: readonly RunIn[]): SpendEnergy {
	return {
		wh: energyOf(runs),
		measuredWh: measuredOf(runs),
		cleaner: cleanerOf(runs),
		waits: waitsToTry(runs),
	};
}
