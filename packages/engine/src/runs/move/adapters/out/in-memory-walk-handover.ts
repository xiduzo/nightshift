import { Refusal } from "@nightshift/refusal";
import type { LoggedEvent } from "../../../../log";
import type { WalkHandover } from "../../application/ports";

export type WalkState = {
	checkpoint: string;
	transcripts: Record<string, readonly number[]>;
};

export function inMemoryWalkHandover(here = "this-computer") {
	const walkers = new Map<string, string>();
	const arriving = new Set<string>();
	let keepFails = false;

	const lastOf = (seqs: readonly number[] | undefined) => seqs?.at(-1) ?? 0;

	const twin = {
		walkState: new Map<string, WalkState>(),
		archive: new Map<string, WalkState>(),
		kept: [] as string[],
		moves: [] as LoggedEvent[],
		walkerOf(runId: string): string {
			return walkers.get(runId) ?? here;
		},
		failNextKeep() {
			keepFails = true;
		},
		arrived(runId: string) {
			arriving.delete(runId);
		},

		async keep(runId: string) {
			if (keepFails) {
				keepFails = false;
				throw new Refusal(
					"unavailable",
					"The Host of this Space cannot be reached.",
				);
			}
			if (twin.walkerOf(runId) !== here) return;
			const state = twin.walkState.get(runId) ?? {
				checkpoint: "",
				transcripts: {},
			};
			twin.archive.set(runId, structuredClone(state));
			twin.kept.push(runId);
		},
		async moved(event: LoggedEvent) {
			if (event.type !== "WalkerMoved" || !event.runId) return;
			twin.moves.push(event);
			walkers.set(event.runId, event.payload.to);
			if (event.payload.to === here) arriving.add(event.runId);
			else arriving.delete(event.runId);
		},
		async arriving(runId: string) {
			return arriving.has(runId);
		},
		async takeCheckpoint(run: { id: string }) {
			const kept = twin.archive.get(run.id);
			if (!kept) return false;
			const own = twin.walkState.get(run.id);
			twin.walkState.set(run.id, {
				checkpoint: kept.checkpoint,
				transcripts: own?.transcripts ?? {},
			});
			return true;
		},
		async takeTranscripts(run: { id: string }) {
			const kept = twin.archive.get(run.id);
			if (!kept) return 0;
			const own = twin.walkState.get(run.id) ?? {
				checkpoint: "",
				transcripts: {},
			};
			const transcripts = { ...own.transcripts };
			let lastSeq = 0;
			for (const [stepId, seqs] of Object.entries(kept.transcripts)) {
				if (lastOf(transcripts[stepId]) < lastOf(seqs)) {
					transcripts[stepId] = [...seqs];
				}
				lastSeq = Math.max(lastSeq, ...seqs);
			}
			twin.walkState.set(run.id, { ...own, transcripts });
			return lastSeq;
		},
	};
	return twin satisfies WalkHandover;
}

export type InMemoryWalkHandover = ReturnType<typeof inMemoryWalkHandover>;
