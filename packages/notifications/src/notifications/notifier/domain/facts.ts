import type { GateUrgency } from "@nightshift/flows";

import { runEndKey } from "../../../contract";

export type NotifierFact = {
	spaceId: string;
	runId: string;
	seq: number;
	changes: "summary" | "detail" | "spend";
} & (
	| { kind: "gate-opened"; stepId: string; urgency?: GateUrgency }
	| {
			kind: "wait-started";
			stepId: string;
			reason: string;
			deviceName: string | null;
	  }
	| { kind: "wait-ended"; stepId: string }
	| { kind: "step-ended"; stepId: string }
	| { kind: "run-ended"; status: string }
	| { kind: "scored" }
	| { kind: "other" }
);

type StartedByNightShift = null;

export type RunRef = {
	title: string;
	personId: string | StartedByNightShift;
	stopAt: number | null;
	sleeping: boolean;
};

export function factsBySpace<F extends { spaceId: string }>(
	facts: readonly F[],
): Map<string, F[]> {
	const bySpace = new Map<string, F[]>();
	for (const fact of facts) {
		const list = bySpace.get(fact.spaceId) ?? [];
		list.push(fact);
		bySpace.set(fact.spaceId, list);
	}
	return bySpace;
}

export type RunEnd = {
	kind: "run-finished" | "run-failed";
	key: string;
	runId: string;
};

export function endedRuns(facts: readonly NotifierFact[]): RunEnd[] {
	const ends: RunEnd[] = [];
	for (const fact of facts) {
		if (fact.kind !== "run-ended") continue;
		if (fact.status !== "finished" && fact.status !== "failed") continue;
		ends.push({
			kind: fact.status === "finished" ? "run-finished" : "run-failed",
			key: runEndKey(fact.runId, fact.seq),
			runId: fact.runId,
		});
	}
	return ends;
}

export function changedRuns(
	facts: readonly NotifierFact[],
	told: ReadonlySet<string>,
): Set<string> {
	return new Set(
		facts
			.filter(
				(f) =>
					f.changes === "summary" &&
					f.kind !== "gate-opened" &&
					!told.has(f.runId),
			)
			.map((f) => f.runId),
	);
}
