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

export type RestoreNote = {
	spaceId: string;
	projectId: string;
	note: KeptRef;
};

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
