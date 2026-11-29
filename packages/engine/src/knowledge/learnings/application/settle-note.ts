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

/** One note of a learning that waits, what a person decided, and who. */
export type SettleNote = {
	spaceId: string;
	projectId: string;
	note: WaitingNote;
	decision: "keep" | "delete";
	by: NotePerson;
	/** Keep: the scope the note is kept for. Absent: the scope it is proposed for. */
	scope?: LearningScope;
};

/**
 * Keeps or deletes one note of a learning that waits: keep adds it to the
 * learning's file in the folder of its scope under `learnings/accepted/`
 * with who kept it and when, and both take it out of the proposed file. A proposed file with no note left
 * goes. It holds the folder as `settleLearning` does, refuses what it
 * refuses, a note the file no longer has, and a scope that names a flow
 * or a node the project does not have: then the note still waits.
 *
 * A note can propose a change to a kept note (ADR 48). Keep of a note
 * that replaces one keeps the new note and retires the old one, with
 * "Replaced by a newer note." Keep of a note that retires one retires it
 * and keeps nothing. When the kept note is gone, Keep is refused and
 * nothing changes. Delete never changes a kept note.
 *
 * Refuses a Person who may not change knowledge (`access.openSpace`).
 */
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
			// The kept notes it changes are found first: when they are gone, nothing is kept.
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
