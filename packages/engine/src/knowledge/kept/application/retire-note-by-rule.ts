import {
	learningPathIn,
	NIGHT_SHIFT_NAME,
	noteOrigin,
} from "@nightshift/flows";
import type { KnowledgeReconciler } from "../../sync";
import {
	filedNote,
	type KeptRef,
	keptNoteGone,
	retireKept,
	toldNoteStays,
	trialNoteGone,
} from "../domain/kept";
import type { KeptFolder } from "./ports";

export type RetireNoteByRulePorts = {
	folder: KeptFolder;
	holds: Pick<KnowledgeReconciler, "startStep">;
	now: () => number;
};

export type RetireNoteByRule = {
	projectId: string;
	note: KeptRef;
	reason: string;
};

export const retireNoteByRule =
	(ports: RetireNoteByRulePorts) =>
	async ({ projectId, note, reason }: RetireNoteByRule): Promise<void> => {
		const onTrial = learningPathIn(note.file, "trial", "retired") !== null;
		const gone = onTrial ? trialNoteGone : keptNoteGone;
		const hold = await ports.holds.startStep(projectId);
		try {
			const files = {
				text: (at: string) => ports.folder.text(projectId, at),
				append: (at: string, text: string) =>
					ports.folder.append(projectId, at, text),
				write: (at: string, text: string) =>
					ports.folder.write(projectId, at, text),
				remove: (at: string) => ports.folder.remove(projectId, at),
			};
			const found = await filedNote(files, note);
			if (!found) throw gone();
			if (noteOrigin(found, note.file) === "told") throw toldNoteStays();
			const retired = await retireKept(files, note, {
				by: NIGHT_SHIFT_NAME,
				at: ports.now(),
				replaced: false,
				reason,
			});
			if (!retired) throw gone();
		} finally {
			await hold.done();
		}
	};
