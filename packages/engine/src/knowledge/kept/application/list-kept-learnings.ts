import { acceptedLearningDir } from "@nightshift/flows";
import { iso } from "@nightshift/time";
import { noteId } from "../../../contract";
import type { KnowledgeDocuments, SpaceStatus } from "../../sync";
import { NOTE_USE_MS, noteDoubt, noteGets } from "../domain/doubt";
import { type FiledReads, filedNotes } from "../domain/filed";
import type { KeptLearning } from "../domain/kept";
import { scopeExists } from "../domain/scope";
import type { NoteUseLog, ScopeFlows } from "./ports";

export type ListKeptLearningsPorts = {
	status: Pick<SpaceStatus, "spaceOf">;
	documents: Pick<KnowledgeDocuments, "open">;
	archive: FiledReads["archive"];
	flows: ScopeFlows;
	noteUses: NoteUseLog;
	now: () => number;
};

/** The project whose kept notes to list. */
export type ListKeptLearnings = { projectId: string };

/** The most sessions of the last 30 days the list reads. */
const MAX_NOTE_USES = 5_000;

/**
 * The notes people kept in a project, of every scope, newest first, as
 * this computer has them: the Host is not asked. Each has its id, its
 * scope, who kept or told it and when, and its file. From the log of the
 * last 30 days: how many steps got it, and when the last one did. And a
 * doubt (`noteDoubt`, ADR 48): its flow or node is gone, the limits left
 * it out each time, or no step ran in its scope for 30 days. The doubt is
 * derived here each time. Nothing stores it, and nothing retires a note
 * for it.
 *
 * It checks no role: the `Knowledge` door has no actor yet (E-doors adds it).
 */
export const listKeptLearnings =
	(ports: ListKeptLearningsPorts) =>
	async ({ projectId }: ListKeptLearnings): Promise<KeptLearning[]> => {
		const filed = await filedNotes(ports, projectId, "accepted");
		if (filed.length === 0) return [];
		const now = ports.now();
		const [flows, uses] = await Promise.all([
			ports.flows.flows(projectId),
			ports.noteUses.uses(projectId, {
				since: now - NOTE_USE_MS,
				limit: MAX_NOTE_USES,
			}),
		]);
		/** Whether the project has the flow and node of a scope, read once for each. */
		const exists = new Map<string, boolean>();
		return filed
			.map(({ file, changedAt, scope, note }) => {
				const id = noteId(note.text);
				const dir = acceptedLearningDir(scope);
				if (!exists.has(dir)) exists.set(dir, scopeExists(scope, flows));
				const keptAt = note.at ?? changedAt;
				const learning: KeptLearning = {
					id,
					text: note.text,
					scope,
					by: note.by,
					how: note.how,
					day: note.at === null ? null : iso(note.at).slice(0, 10),
					file,
					...noteGets(id, uses),
					doubt: noteDoubt(
						{ id, scope, keptAt },
						{ exists: exists.get(dir) ?? false, uses, now },
					),
				};
				return { learning, keptAt };
			})
			.sort(
				(a, b) =>
					b.keptAt - a.keptAt || a.learning.file.localeCompare(b.learning.file),
			)
			.map(({ learning }) => learning);
	};
