import type { RunLog, RunState } from "../../../../log";
import { type RunAnswers, runAnswers } from "./run-pages";

type Seen = { lastSeq: number; answers: RunAnswers };

type Kept = Seen & { spaceId: string };

export type GateRun = { id: string; lastSeq: number };

export type KeptAnswers = (
	spaceId: string,
	runs: readonly GateRun[],
) => Promise<Map<string, RunAnswers>>;

const seenAnswers = (state: RunState): Seen => ({
	lastSeq: state.lastSeq,
	answers: runAnswers(state),
});

export function keptAnswers(log: Pick<RunLog, "derive">): KeptAnswers {
	const kept = new Map<string, Kept>();
	return async (spaceId, runs) => {
		const found = new Map<string, RunAnswers>();
		const stale: string[] = [];
		for (const run of runs) {
			const known = kept.get(run.id);
			if (known && known.lastSeq === run.lastSeq) {
				known.spaceId = spaceId;
				found.set(run.id, known.answers);
			} else stale.push(run.id);
		}
		const derived = await log.derive(stale, seenAnswers);
		for (const [id, seen] of derived) {
			found.set(id, seen.answers);
			kept.set(id, { ...seen, spaceId });
		}
		for (const [id, known] of kept) {
			if (known.spaceId === spaceId && !found.has(id)) kept.delete(id);
		}
		return found;
	};
}
