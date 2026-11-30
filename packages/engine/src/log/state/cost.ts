import type { CostSource } from "@nightshift/agents/pricing";
import type { EnginePayloads } from "../events";
import type { DerivedSession } from "./run-state";

export type CostTally = {
	usd: number;
	estimated: boolean;
	missing: number;
	calls: number;
};

export const NO_COST: CostTally = {
	usd: 0,
	estimated: false,
	missing: 0,
	calls: 0,
};

export function addCost(a: CostTally, b: CostTally): CostTally {
	return {
		usd: a.usd + b.usd,
		estimated: a.estimated || b.estimated,
		missing: a.missing + b.missing,
		calls: a.calls + b.calls,
	};
}

export function sessionCost(
	session: Pick<DerivedSession, "ending" | "spent">,
): CostTally {
	const { ending, spent } = session;
	const known =
		ending?.costUsd != null ? ending : spent?.costUsd != null ? spent : null;
	if (known?.costUsd != null) {
		return {
			usd: known.costUsd,
			estimated: known.costSource === "estimated",
			missing: 0,
			calls: 1,
		};
	}
	if (!ending) return NO_COST;
	return {
		...NO_COST,
		missing: ending.outcome === "finished" ? 1 : 0,
		calls: 1,
	};
}

export function stepEndCost(payload: EnginePayloads["StepEnded"]): CostTally {
	return deciderCost(payload.costUsd, payload.costSource);
}

export function deciderCost(
	costUsd: number | null | undefined,
	costSource: CostSource | null | undefined,
): CostTally {
	if (costUsd == null) {
		return costSource === null ? { ...NO_COST, missing: 1, calls: 1 } : NO_COST;
	}
	return {
		usd: costUsd,
		estimated: costSource === "estimated",
		missing: 0,
		calls: 1,
	};
}
