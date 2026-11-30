import type { Database } from "@nightshift/db";
import type { RunWalks } from "../../../../graph";
import {
	applyWalkerMoves,
	parseTranscript,
	runsArriving,
	stepIdsOfRun,
} from "../../../../log";
import type { RunsPort } from "../../../../peers";
import type { WalkHandover } from "../../application/ports";

export type ArchiveWalkHandoverDeps = {
	db: Database;
	walkerId(): Promise<string>;
	archive: Pick<RunsPort, "keepWalk" | "archived">;
	walks: Pick<RunWalks, "exportWalk" | "importWalk" | "importTranscript">;
};

export function archiveWalkHandover(
	deps: ArchiveWalkHandoverDeps,
): WalkHandover {
	const { db, archive, walks } = deps;
	return {
		async keep(runId) {
			await archive.keepWalk(await walks.exportWalk(runId));
		},
		moved: (event) => applyWalkerMoves(db, [event]),
		async arriving(runId) {
			const self = await deps.walkerId();
			return (await runsArriving(db, [self], [runId])).includes(runId);
		},
		async takeCheckpoint(run) {
			const checkpoint = await archive.archived({
				kind: "checkpoint",
				spaceId: run.spaceId,
				runId: run.id,
			});
			if (checkpoint === null) return false;
			await walks.importWalk(run.id, checkpoint);
			return true;
		},
		async takeTranscripts(run) {
			let lastSeq = 0;
			for (const stepId of await stepIdsOfRun(db, run.id)) {
				const text = await archive.archived({
					kind: "transcript",
					spaceId: run.spaceId,
					runId: run.id,
					stepId,
				});
				if (text === null) continue;
				await walks.importTranscript(run.id, stepId, text);
				for (const entry of parseTranscript(text)) {
					lastSeq = Math.max(lastSeq, entry.seq);
				}
			}
			return lastSeq;
		},
	};
}
