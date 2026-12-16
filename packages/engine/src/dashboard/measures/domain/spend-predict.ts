import type { Spread } from "./measure-types";
import {
	type CostSteadiness,
	type FlowScore,
	PREDICT_MEASURES,
	type PredictMeasure,
} from "./spend-types";

const RANK: Record<CostSteadiness, number> = {
	steady: 0,
	varies: 1,
	unsteady: 2,
};

export function scoreOf(
	steadiness: Record<PredictMeasure, CostSteadiness | null>,
	energyMeasured: boolean,
): FlowScore | null {
	let worst: FlowScore | null = null;
	for (const by of PREDICT_MEASURES) {
		if (by === "energy" && !energyMeasured) continue;
		const own = steadiness[by];
		if (
			own !== null &&
			(worst === null || RANK[own] > RANK[worst.steadiness])
		) {
			worst = { steadiness: own, by };
		}
	}
	return worst;
}

export function extraOver(
	values: readonly number[],
	usual: Spread | null,
): number {
	if (!usual) return 0;
	return values.reduce(
		(sum, value) => sum + Math.max(value - usual.median, 0),
		0,
	);
}
