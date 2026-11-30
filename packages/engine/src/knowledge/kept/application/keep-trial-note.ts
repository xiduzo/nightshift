import { NIGHT_SHIFT_NAME } from "@nightshift/flows";
import type { KnowledgeReconciler } from "../../sync";
import {
	type KeptRef,
	keepTrialInPlace,
	type NoteFiles,
	trialNoteGone,
} from "../domain/kept";
import type { KeptFolder } from "./ports";

export type KeepTrialNotePorts = {
	folder: KeptFolder;
	holds: Pick<KnowledgeReconciler, "startStep">;
	now: () => number;
};

export type KeepTrialNote = { projectId: string; note: KeptRef };

export type KeptTrialNote = { replaced: KeptRef[] };

export const keepTrialNote =
	(ports: KeepTrialNotePorts) =>
	async ({ projectId, note }: KeepTrialNote): Promise<KeptTrialNote> => {
		const hold = await ports.holds.startStep(projectId);
		try {
			const files: NoteFiles = {
				paths: (dir) => ports.folder.paths(projectId, dir),
				text: (at) => ports.folder.text(projectId, at),
				append: (at, text) => ports.folder.append(projectId, at, text),
				write: (at, text) => ports.folder.write(projectId, at, text),
				remove: (at) => ports.folder.remove(projectId, at),
			};
			const replaced = await keepTrialInPlace(files, note, {
				by: NIGHT_SHIFT_NAME,
				at: ports.now(),
			});
			if (replaced === null) throw trialNoteGone();
			return { replaced };
		} finally {
			await hold.done();
		}
	};
