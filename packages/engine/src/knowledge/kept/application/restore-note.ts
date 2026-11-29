import type { Permissions } from "@nightshift/auth";
import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import type { KnowledgeReconciler } from "../../sync";
import { type KeptRef, restoreRetired, retiredNoteGone } from "../domain/kept";
import type { KeptFolder } from "./ports";

const CHANGES_KNOWLEDGE: Permissions = { run: ["start"] };

export type RestoreNotePorts = {
	access: Pick<Access, "openSpace">;
	folder: KeptFolder;
	holds: Pick<KnowledgeReconciler, "startStep">;
};

/** One retired note of a project: its file in `learnings/retired/`, and its id. */
export type RestoreNote = {
	spaceId: string;
	projectId: string;
	note: KeptRef;
};

/**
 * Restores one retired note (ADR 48): it goes back to the path it had in
 * `learnings/accepted/`, so it has the scope it had, with who kept it.
 * The lines of its retire go. The next step of that scope gets it again.
 * It holds the folder as a step does. Refuses a note its file no longer
 * has: then nothing changes.
 *
 * Refuses a Person who may not change knowledge (`access.openSpace`).
 */
export const restoreNote =
	(ports: RestoreNotePorts) =>
	async (
		actor: Actor,
		{ spaceId, projectId, note }: RestoreNote,
	): Promise<void> => {
		await ports.access.openSpace(actor, { spaceId, need: CHANGES_KNOWLEDGE });
		const hold = await ports.holds.startStep(projectId);
		try {
			const restored = await restoreRetired(
				{
					text: (at) => ports.folder.text(projectId, at),
					append: (at, text) => ports.folder.append(projectId, at, text),
					write: (at, text) => ports.folder.write(projectId, at, text),
					remove: (at) => ports.folder.remove(projectId, at),
				},
				note,
			);
			if (!restored) throw retiredNoteGone();
		} finally {
			await hold.done();
		}
	};
