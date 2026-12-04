import type { Spread } from "./measure-types";
import { spreadOf } from "./stats";

const TYPICAL_BAND = 0.2;
const MARKED_ABOVE = 0.5;
const RUNS_FOR_TYPICAL = 5;
export const USUAL_PERIODS = 3;
export const USUAL_MIN_PERIODS = 2;
const COSTLY_FACTOR = 2;

export type EnergyPosition =
	| { kind: "typical" }
	| { kind: "above" | "below"; percent: number; marked: boolean };

export type CleanerCount = { in: number; of: number };

export const USUAL_PLACES = ["below", "within", "above"] as const;
export type UsualPlace = {
	low: number;
	high: number;
	periods: number;
	place: (typeof USUAL_PLACES)[number];
};

export type Leaf = { saves: number; good: number; runs: number };

function knownEnergy(peers: readonly (number | null | undefined)[]): number[] {
	return peers.filter((wh): wh is number => wh != null);
}

export function usualEnergy(
	peers: readonly (number | null | undefined)[],
): Spread | null {
	return spreadOf(knownEnergy(peers));
}

export function energyAgainst(
	wh: number,
	median: number,
): EnergyPosition | null {
	if (median <= 0) return null;
	const gap = wh / median - 1;
	if (Math.abs(gap) <= TYPICAL_BAND) return { kind: "typical" };
	return {
		kind: gap > 0 ? "above" : "below",
		percent: Math.round(Math.abs(gap) * 100),
		marked: gap >= MARKED_ABOVE,
	};
}

export function energyPosition(
	wh: number,
	usual: Spread | null,
): EnergyPosition | null {
	if (!usual || usual.count < RUNS_FOR_TYPICAL) return null;
	return energyAgainst(wh, usual.median);
}

export function usualPlace(
	total: number,
	earlier: readonly (number | null)[],
): UsualPlace | null {
	const known = knownEnergy(earlier);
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

export function costlyLimit(usual: Spread | null): number | null {
	if (!usual || usual.count < RUNS_FOR_TYPICAL || usual.median <= 0) {
		return null;
	}
	return usual.median * COSTLY_FACTOR;
}

export function shareOf(
	part: number | null,
	whole: number | null,
): number | null {
	if (part === null || whole === null || whole <= 0) return null;
	return Math.round((part / whole) * 100);
}

export function cleanerCount(
	hours: readonly (boolean | null | undefined)[],
): CleanerCount | null {
	const placed = hours.filter((cleaner) => cleaner != null);
	if (placed.length === 0) return null;
	return { in: placed.filter(Boolean).length, of: placed.length };
}

export function leafOf(
	other: { runs: number; good: number; usualWh: number | null },
	current: { runs: number; good: number; usualWh: number | null },
): Leaf | null {
	if (
		other.runs < RUNS_FOR_TYPICAL ||
		current.runs < RUNS_FOR_TYPICAL ||
		other.usualWh === null ||
		current.usualWh === null ||
		current.usualWh <= 0 ||
		other.good / other.runs < current.good / current.runs
	) {
		return null;
	}
	const saves = Math.round((1 - other.usualWh / current.usualWh) * 100);
	return saves < 1 ? null : { saves, good: other.good, runs: other.runs };
}

type RunEnergyPlace = {
	wh: number;
	measuredWh: number;
	modelsWh: number;
	position: EnergyPosition | null;
	usual: number | null;
	runs: number;
	needs: number;
};

export function runEnergyPlace(
	energy: { wh: number; measuredWh: number; modelsWh: number } | null,
	peers: readonly (number | null | undefined)[],
): RunEnergyPlace | null {
	if (energy === null) return null;
	const usual = usualEnergy(peers);
	return {
		...energy,
		position: energyPosition(energy.wh, usual),
		usual: usual?.median ?? null,
		runs: usual?.count ?? 0,
		needs: RUNS_FOR_TYPICAL,
	};
}
