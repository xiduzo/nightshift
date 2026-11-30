import type { Permissions } from "@nightshift/auth";
import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import type { KnowledgeReconciler } from "../../sync";
import { type KeptRef, keepTrialInPlace, trialNoteGone } from "../domain/kept";
import type { KeptFolder } from "./ports";

const CHANGES_KNOWLEDGE: Permissions = { run: ["start"] };

export type KeepNotePorts = {
	access: Pick<Access, "openSpace">;
	folder: KeptFolder;
	holds: Pick<KnowledgeReconciler, "startStep">;
	now: () => number;
};

export type KeepNote = {
	spaceId: string;
	projectId: string;
	note: KeptRef;
	by: { id: string; name: string };
};

export const keepNote =
	(ports: KeepNotePorts) =>
	async (
		actor: Actor,
		{ spaceId, projectId, note, by }: KeepNote,
	): Promise<void> => {
		await ports.access.openSpace(actor, { spaceId, need: CHANGES_KNOWLEDGE });
		const hold = await ports.holds.startStep(projectId);
		try {
			const replaced = await keepTrialInPlace(
				{
					paths: (dir) => ports.folder.paths(projectId, dir),
					text: (at) => ports.folder.text(projectId, at),
					append: (at, text) => ports.folder.append(projectId, at, text),
					write: (at, text) => ports.folder.write(projectId, at, text),
					remove: (at) => ports.folder.remove(projectId, at),
				},
				note,
				{ by: by.name, at: ports.now() },
			);
			if (replaced === null) throw trialNoteGone();
		} finally {
			await hold.done();
		}
	};
