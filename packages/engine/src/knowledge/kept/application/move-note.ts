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

export type MoveNote = {
	spaceId: string;
	projectId: string;
	note: KeptRef;
	scope: LearningScope;
};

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
