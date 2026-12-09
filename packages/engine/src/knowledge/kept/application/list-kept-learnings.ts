import { acceptedLearningDir, noteOrigin } from "@nightshift/flows";
import { iso } from "@nightshift/time";
import type { Access } from "../../../access";
import { type Actor, noteId } from "../../../contract";
import type { KnowledgeDocuments, SpaceStatus } from "../../sync";
import {
	NOTE_DOUBT_MS,
	NOTE_USE_MS,
	noteDoubt,
	noteGets,
} from "../domain/doubt";
import { type FiledReads, filedNotes } from "../domain/filed";
import type { KeptLearning } from "../domain/kept";
import { scopeExists } from "../domain/scope";
import type { NoteUseLog, ScopeFlows } from "./ports";

export type ListKeptLearningsPorts = {
	access: Pick<Access, "openSpace">;
	status: Pick<SpaceStatus, "spaceOf">;
	documents: Pick<KnowledgeDocuments, "open">;
	archive: FiledReads["archive"];
	flows: ScopeFlows;
	noteUses: NoteUseLog;
	now: () => number;
};

export type ListKeptLearnings = { spaceId: string; projectId: string };

const MAX_NOTE_USES = 5_000;

export const listKeptLearnings =
	(ports: ListKeptLearningsPorts) =>
	async (
		actor: Actor,
		{ spaceId, projectId }: ListKeptLearnings,
	): Promise<KeptLearning[]> => {
		await ports.access.openSpace(actor, { spaceId });
		const filed = await filedNotes(ports, projectId, "accepted");
		if (filed.length === 0) return [];
		const now = ports.now();
		const [flows, uses] = await Promise.all([
			ports.flows.flows(projectId),
			ports.noteUses.uses(projectId, {
				since: now - NOTE_DOUBT_MS,
				limit: MAX_NOTE_USES,
			}),
		]);
		const recent = uses.filter((use) => use.at >= now - NOTE_USE_MS);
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
					origin: noteOrigin(note, file),
					day: note.at === null ? null : iso(note.at).slice(0, 10),
					file,
					...noteGets(id, recent),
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
