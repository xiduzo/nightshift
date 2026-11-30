import {
	type LearningScope,
	type NoteOrigin,
	noteOrigin,
} from "@nightshift/flows";
import { iso } from "@nightshift/time";
import { noteId } from "../../../contract";
import { type FiledNote, filedNotes } from "../../kept";
import {
	FACTS_READ,
	lastChanges,
	type NoteLastChange,
	type NoteRecord,
	noteRecords,
	RECORD_DAYS,
	recordOf,
} from "../domain/record";
import { DAY_MS, type TrialProgress, trialProgress } from "../domain/verdict";
import type { NoteLog } from "./ports";

export type FiledReads = Parameters<typeof filedNotes>[0];

export type ListTrialNotesPorts = FiledReads & {
	log: NoteLog;
	now: () => number;
};

export type ListTrialNotes = { projectId: string };

export type TrialLearning = NoteRecord & {
	id: string;
	text: string;
	scope: LearningScope;
	origin: NoteOrigin;
	file: string;
	day: string | null;
	replaces: { id: string; text: string | null } | null;
	progress: TrialProgress;
	lastChange: NoteLastChange | null;
};

export const listTrialNotes =
	(ports: ListTrialNotesPorts) =>
	async ({ projectId }: ListTrialNotes): Promise<TrialLearning[]> => {
		const filed = await filedNotes(ports, projectId, "trial");
		if (filed.length === 0) return [];
		const now = ports.now();
		const [facts, kept] = await Promise.all([
			ports.log.facts(projectId, {
				kinds: ["given", "judged", "changed"],
				limit: FACTS_READ,
			}),
			filedNotes(ports, projectId, "accepted"),
		]);
		const records = noteRecords(facts, now - RECORD_DAYS * DAY_MS);
		const changes = lastChanges(facts);
		const keptText = new Map(
			kept.map(({ note }) => [noteId(note.text), note.text]),
		);
		return filed
			.map(({ file, changedAt, scope, note }: FiledNote) => {
				const id = noteId(note.text);
				const since = note.trialSince ?? changedAt;
				const runs = new Set(
					facts.flatMap((fact) =>
						fact.kind === "given" &&
						fact.at >= since &&
						fact.runId !== null &&
						fact.notes.includes(id)
							? [fact.runId]
							: [],
					),
				).size;
				const learning: TrialLearning = {
					id,
					text: note.text,
					scope,
					origin: noteOrigin(note, file),
					file,
					day:
						note.trialSince === null ? null : iso(note.trialSince).slice(0, 10),
					replaces:
						note.change?.kind === "replaces"
							? {
									id: note.change.id,
									text: keptText.get(note.change.id) ?? null,
								}
							: null,
					...recordOf(records, id),
					progress: trialProgress(since, runs, now),
					lastChange: changes.get(id) ?? null,
				};
				return { learning, since };
			})
			.sort(
				(a, b) =>
					b.since - a.since || a.learning.file.localeCompare(b.learning.file),
			)
			.map(({ learning }) => learning);
	};
