import { event } from "@nightshift/db/schema";
import { migratedDb } from "@nightshift/db/testing";
import type { FlowSources } from "@nightshift/flows";
import { asDate } from "@nightshift/time";
import { inMemoryAccess } from "../../access/adapters/out/in-memory-access";
import type { EnginePayloads } from "../../log";
import { localSpaceId } from "../../testing/test-support";
import { wireKept } from "../kept";
import { inMemoryScopeFlows } from "../kept/adapters/out/in-memory-neighbours";
import { inMemorySync } from "../sync/adapters/out/in-memory-sync";
import { drizzleNoteLog } from "./adapters/out/drizzle-note-log";
import {
	inMemoryCompareTrials,
	inMemoryJudgedRuns,
	inMemoryJudgeFolder,
	inMemoryLearnedNotes,
	inMemorySpaceKeeper,
} from "./adapters/out/in-memory-neighbours";

export const PROJECT_FLOWS: FlowSources = {
	nightly: {
		json: {
			version: 9,
			start: "check",
			nodes: [
				{
					id: "check",
					type: "command",
					command: "true",
					position: { x: 0, y: 0 },
				},
			],
			edges: [],
		},
	},
};

export const NOW = 1_700_000_000_000;
export const DAY = 24 * 60 * 60 * 1000;

type NoteEventType =
	| "KnowledgeNotesGiven"
	| "KnowledgeNotesJudged"
	| "KnowledgeNoteChanged"
	| "KnowledgeTidied";

export type LoggedNoteEvent = {
	[T in NoteEventType]: {
		type: T;
		at: number;
		runId?: string;
		stepId?: string;
		sessionId?: string;
		payload: Omit<EnginePayloads[T], "projectId"> & { projectId?: string };
	};
}[NoteEventType];

export async function judgePorts() {
	const db = await migratedDb();
	const spaceId = await localSpaceId(db);
	const sync = inMemorySync();
	const folder = inMemoryJudgeFolder();
	const flows = inMemoryScopeFlows();
	const clock = { now: NOW };
	const now = () => clock.now;
	const kept = wireKept({
		access: inMemoryAccess(),
		db,
		folder,
		documents: sync.documents,
		archive: sync.archive,
		status: sync.status,
		holds: sync.reconciler,
		flows,
		now,
	});
	let seq = 0;
	return {
		sync,
		folder,
		flows,
		clock,
		now,
		kept,
		keep: kept.keepTrialNote,
		retire: kept.retireNoteByRule,
		status: sync.status,
		documents: sync.documents,
		archive: sync.archive,
		holds: sync.reconciler,
		log: drizzleNoteLog(db),
		runs: inMemoryJudgedRuns(),
		learned: inMemoryLearnedNotes(),
		comparison: inMemoryCompareTrials(),
		keeper: inMemorySpaceKeeper(),
		async put(path: string, text: string, changedAt = NOW - 50 * DAY) {
			folder.put("p1", path, text);
			await sync.publish("p1", path, text, changedAt, "here");
		},
		async logged(logged: LoggedNoteEvent) {
			await db.insert(event).values({
				spaceId,
				runId: logged.runId ?? null,
				stepId: logged.stepId ?? null,
				sessionId: logged.sessionId ?? null,
				type: logged.type,
				payload: JSON.stringify({ projectId: "p1", ...logged.payload }),
				at: asDate(logged.at),
				walkerId: "here",
				walkerSeq: ++seq,
			});
		},
	};
}
