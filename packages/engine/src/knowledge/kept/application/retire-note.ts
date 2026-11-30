import type { Permissions } from "@nightshift/auth";
import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import type { KnowledgeReconciler } from "../../sync";
import { type KeptRef, keptNoteGone, retireKept } from "../domain/kept";
import type { KeptFolder } from "./ports";

const CHANGES_KNOWLEDGE: Permissions = { run: ["start"] };

export type RetireNotePorts = {
	access: Pick<Access, "openSpace">;
	folder: KeptFolder;
	holds: Pick<KnowledgeReconciler, "startStep">;
	now: () => number;
};

export type RetireNote = {
	spaceId: string;
	projectId: string;
	note: KeptRef;
	by: { id: string; name: string };
};

export const retireNote =
	(ports: RetireNotePorts) =>
	async (
		actor: Actor,
		{ spaceId, projectId, note, by }: RetireNote,
	): Promise<void> => {
		await ports.access.openSpace(actor, { spaceId, need: CHANGES_KNOWLEDGE });
		const hold = await ports.holds.startStep(projectId);
		try {
			const retired = await retireKept(
				{
					text: (at) => ports.folder.text(projectId, at),
					append: (at, text) => ports.folder.append(projectId, at, text),
					write: (at, text) => ports.folder.write(projectId, at, text),
					remove: (at) => ports.folder.remove(projectId, at),
				},
				note,
				{ by: by.name, at: ports.now(), replaced: false },
			);
			if (!retired) throw keptNoteGone();
		} finally {
			await hold.done();
		}
	};
