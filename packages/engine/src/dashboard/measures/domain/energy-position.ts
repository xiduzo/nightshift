import type { Spread } from "./measure-types";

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
