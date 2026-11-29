import type { Permissions } from "@nightshift/auth";
import { acceptedLearningDir, type LearningScope } from "@nightshift/flows";
import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import type { KnowledgeReconciler } from "../../sync";
import {
	type KeptRef,
	keptNoteGone,
	movedPath,
	moveKept,
} from "../domain/kept";
import { scopeExists, scopeUnknown } from "../domain/scope";
import type { KeptFolder, ScopeFlows } from "./ports";

const CHANGES_KNOWLEDGE: Permissions = { run: ["start"] };

export type MoveNotePorts = {
	access: Pick<Access, "openSpace">;
	folder: KeptFolder;
	flows: ScopeFlows;
	holds: Pick<KnowledgeReconciler, "startStep">;
};

/** One kept note of a project, and the scope it moves to. */
export type MoveNote = {
	spaceId: string;
	projectId: string;
	note: KeptRef;
	scope: LearningScope;
};

/**
 * Moves one kept note to another scope (ADR 48): to the file of the same
 * name in that scope's folder, with who kept it. So a note of a flow or a
 * node that got another name reaches its steps again, and a person can
 * correct a scope. The next step of the new scope gets the note. A note
 * that is at that scope stays. It holds the folder as a step does.
 * Refuses a scope that names a flow or a node the project does not have,
 * and a note its file no longer has: then nothing changes.
 *
 * Refuses a Person who may not change knowledge (`access.openSpace`).
 */
export const moveNote =
	(ports: MoveNotePorts) =>
	async (
		actor: Actor,
		{ spaceId, projectId, note, scope }: MoveNote,
	): Promise<void> => {
		await ports.access.openSpace(actor, { spaceId, need: CHANGES_KNOWLEDGE });
		if (
			scope.kind !== "project" &&
			!scopeExists(scope, await ports.flows.flows(projectId))
		) {
			throw scopeUnknown(scope);
		}
		const to = movedPath(note.file, acceptedLearningDir(scope));
		if (to === null) throw keptNoteGone();
		// It is at that scope: nothing moves.
		if (to === note.file) return;
		const hold = await ports.holds.startStep(projectId);
		try {
			const moved = await moveKept(
				{
					text: (at) => ports.folder.text(projectId, at),
					append: (at, text) => ports.folder.append(projectId, at, text),
					write: (at, text) => ports.folder.write(projectId, at, text),
					remove: (at) => ports.folder.remove(projectId, at),
				},
				note,
				to,
			);
			if (!moved) throw keptNoteGone();
		} finally {
			await hold.done();
		}
	};
