import type { RunState } from "./run-state";

export type CopyStamp = {
	opening: number;
	ended: boolean;
};

export function copyStamps(run: RunState): ReadonlyMap<string, CopyStamp> {
	const stamps = new Map<string, CopyStamp>();
	for (const [stepId, step] of run.steps) {
		stamps.set(stepId, {
			opening: step.openings.length,
			ended: step.openings.at(-1)?.end != null,
		});
	}
	return stamps;
}

export function stampHolds(
	stamp: CopyStamp | undefined,
	known: CopyStamp | null,
): boolean {
	if (stamp === undefined) return true;
	if (known === null) return false;
	return stamp.opening === known.opening && (stamp.ended || !known.ended);
}
