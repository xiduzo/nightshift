import type { Permissions } from "@nightshift/auth";
import {
	type LearningScope,
	learningNotes,
	PROJECT_SCOPE,
	proposedLearningOf,
	toldLearningFileName,
} from "@nightshift/flows";
import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import type { KnowledgeDocuments, KnowledgeReconciler } from "../../sync";
import { acceptNote, proposedFile } from "../domain/proposed";
import { scopeExists, scopeUnknown } from "../domain/scope";
import {
	emptyNote,
	learningGone,
	type NotePerson,
	noteIn,
	type WaitingNote,
} from "../domain/waiting";
import type { LearningFolder, ScopeFlows } from "./ports";

const CHANGES_KNOWLEDGE: Permissions = { run: ["start"] };

export type TellLearningPorts = {
	access: Pick<Access, "openSpace">;
	folder: Pick<LearningFolder, "has" | "text" | "append" | "write" | "remove">;
	flows: ScopeFlows;
	documents: Pick<KnowledgeDocuments, "open">;
	holds: Pick<KnowledgeReconciler, "startStep">;
	now: () => number;
};

/** The note a person wrote, who wrote it, and the note that waits it replaces. */
export type TellLearning = {
	spaceId: string;
	projectId: string;
	note: string;
	by: NotePerson;
	replaces?: WaitingNote;
	/** The scope the note is told for. Absent: the project. */
	scope?: LearningScope;
};

/**
 * Keeps a note a person wrote, in their own file (`told-<person>.md`) in
 * the folder of its scope under `learnings/accepted/`, with who told it
 * and when: agents read it. With
 * `replaces`, the note takes the place of a note that waits, which leaves
 * its proposed file as a delete does. Refuses an empty note, a scope that
 * names a flow or a node the project does not have, and a note to replace
 * that no longer waits: then nothing is kept.
 *
 * Refuses a Person who may not change knowledge (`access.openSpace`).
 */
export const tellLearning =
	(ports: TellLearningPorts) =>
	async (
		actor: Actor,
		{
			spaceId,
			projectId,
			note,
			by,
			replaces,
			scope = PROJECT_SCOPE,
		}: TellLearning,
	): Promise<void> => {
		await ports.access.openSpace(actor, { spaceId, need: CHANGES_KNOWLEDGE });
		if (learningNotes([note]).length === 0) throw emptyNote();
		if (replaces && !proposedLearningOf(replaces.id)) throw learningGone();
		if (
			scope.kind !== "project" &&
			!scopeExists(scope, await ports.flows.flows(projectId))
		) {
			throw scopeUnknown(scope);
		}
		const hold = await ports.holds.startStep(projectId);
		try {
			// What it replaces is found first: when it is gone, nothing is kept.
			const file = replaces
				? await proposedFile(
						replaces.id,
						(at) => ports.folder.text(projectId, at),
						async () => (await ports.documents.open(projectId)).entries(),
					)
				: null;
			const replaced =
				file && replaces
					? { path: file.path, ...noteIn(file.content, replaces) }
					: null;
			await acceptNote(
				{
					has: (at) => ports.folder.has(projectId, at),
					append: (at, text) => ports.folder.append(projectId, at, text),
				},
				toldLearningFileName(by.id),
				note,
				{ how: "told", by, at: ports.now(), scope },
			);
			if (replaced) {
				await (replaced.rest.notes === 0
					? ports.folder.remove(projectId, replaced.path)
					: ports.folder.write(projectId, replaced.path, replaced.rest.text));
			}
		} finally {
			await hold.done();
		}
	};
