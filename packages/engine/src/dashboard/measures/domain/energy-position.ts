import type { Spread } from "./measure-types";
import { spreadOf } from "./stats";

export const TYPICAL_BAND = 0.2;
export const MARKED_ABOVE = 0.5;
export const RUNS_FOR_TYPICAL = 5;

export type EnergyPosition =
	| { kind: "typical" }
	| { kind: "above" | "below"; percent: number; marked: boolean };

export function energyPosition(
	wh: number,
	usual: Spread | null,
): EnergyPosition | null {
	if (!usual || usual.count < RUNS_FOR_TYPICAL || usual.median <= 0) {
		return null;
	}
	const gap = wh / usual.median - 1;
	if (Math.abs(gap) <= TYPICAL_BAND) return { kind: "typical" };
	return {
		kind: gap > 0 ? "above" : "below",
		percent: Math.round(Math.abs(gap) * 100),
		marked: gap >= MARKED_ABOVE,
	};
}

export type RunEnergyPlace = {
	wh: number;
	measuredWh: number;
	modelsWh: number;
	position: EnergyPosition | null;
	usual: number | null;
	runs: number;
};

export function runEnergyPlace(
	run: {
		id: string;
		energy?: { wh: number; measuredWh: number; modelsWh: number } | null;
	},
	finished: readonly { energy?: { wh: number } | null }[],
): RunEnergyPlace | null {
	if (run.energy == null) return null;
	const known = finished.flatMap((other) =>
		other.energy == null ? [] : [other.energy.wh],
	);
	const usual = spreadOf(known);
	return {
		wh: run.energy.wh,
		measuredWh: run.energy.measuredWh,
		modelsWh: run.energy.modelsWh,
		position: energyPosition(run.energy.wh, usual),
		usual: usual?.median ?? null,
		runs: known.length,
	};
}
