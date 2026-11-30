import type { Permissions } from "@nightshift/auth";
import { type LearningScope, proposedLearningOf } from "@nightshift/flows";
import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import {
	changeTargets,
	type NoteFiles,
	retireKept,
	type ScopeFlows,
	scopeExists,
	scopeUnknown,
} from "../../kept";
import type { KnowledgeDocuments, KnowledgeReconciler } from "../../sync";
import { acceptNote, proposedFile } from "../domain/proposed";
import {
	learningGone,
	type NotePerson,
	noteIn,
	type WaitingNote,
} from "../domain/waiting";
import type { LearningFolder } from "./ports";

const CHANGES_KNOWLEDGE: Permissions = { run: ["start"] };

export type SettleNotePorts = {
	access: Pick<Access, "openSpace">;
	folder: Pick<
		LearningFolder,
		"has" | "text" | "append" | "write" | "remove" | "paths"
	>;
	flows: ScopeFlows;
	documents: Pick<KnowledgeDocuments, "open">;
	holds: Pick<KnowledgeReconciler, "startStep">;
	now: () => number;
};

export type SettleNote = {
	spaceId: string;
	projectId: string;
	note: WaitingNote;
	decision: "keep" | "delete";
	by: NotePerson;
	scope?: LearningScope;
};

export const settleNote =
	(ports: SettleNotePorts) =>
	async (
		actor: Actor,
		{ spaceId, projectId, note, decision, by, scope }: SettleNote,
	): Promise<void> => {
		await ports.access.openSpace(actor, { spaceId, need: CHANGES_KNOWLEDGE });
		if (!proposedLearningOf(note.id)) throw learningGone();
		const hold = await ports.holds.startStep(projectId);
		try {
			const { path, content } = await proposedFile(
				note.id,
				(at) => ports.folder.text(projectId, at),
				async () => (await ports.documents.open(projectId)).entries(),
			);
			const found = noteIn(content, note);
			const files: NoteFiles = {
				paths: (dir) => ports.folder.paths(projectId, dir),
				text: (at) => ports.folder.text(projectId, at),
				append: (at, text) => ports.folder.append(projectId, at, text),
				write: (at, text) => ports.folder.write(projectId, at, text),
				remove: (at) => ports.folder.remove(projectId, at),
			};
			const change = decision === "keep" ? found.change : null;
			const targets = await changeTargets(files, change);
			if (decision === "keep" && change?.kind !== "retires") {
				const keptFor = scope ?? found.scope;
				if (
					keptFor.kind !== "project" &&
					!scopeExists(keptFor, await ports.flows.flows(projectId))
				) {
					throw scopeUnknown(keptFor);
				}
				await acceptNote(
					{
						has: (at) => ports.folder.has(projectId, at),
						append: (at, text) => ports.folder.append(projectId, at, text),
					},
					note.id,
					found.note,
					{ how: "kept", by, at: ports.now(), scope: keptFor },
					found.preface,
				);
			}
			for (const target of targets) {
				await retireKept(files, target, {
					by: by.name,
					at: ports.now(),
					replaced: change?.kind === "replaces",
				});
			}
			await (found.rest.notes === 0
				? ports.folder.remove(projectId, path)
				: ports.folder.write(projectId, path, found.rest.text));
		} finally {
			await hold.done();
		}
	};
