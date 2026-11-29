import type { Permissions } from "@nightshift/auth";
import {
	acceptedLearningDir,
	type LearningScope,
	proposedLearningOf,
} from "@nightshift/flows";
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
import { keptFileParts, proposedFile } from "../domain/proposed";
import { learningGone, type NotePerson } from "../domain/waiting";
import type { LearningFolder } from "./ports";

const CHANGES_KNOWLEDGE: Permissions = { run: ["start"] };

export type SettleLearningPorts = {
	access: Pick<Access, "openSpace">;
	folder: LearningFolder;
	flows: ScopeFlows;
	documents: Pick<KnowledgeDocuments, "open">;
	holds: Pick<KnowledgeReconciler, "startStep">;
	now: () => number;
};

/** One step's proposed learnings, by the name of its file, and what a person decided. */
export type SettleLearning = {
	spaceId: string;
	projectId: string;
	id: string;
	decision: "keep" | "delete";
	/** Who decides: their name marks a kept note that a note of it retires. */
	by: NotePerson;
	/** Keep: the scope every note of it is kept for. Absent: each note for the scope it is proposed for. */
	scope?: LearningScope;
};

/**
 * Keeps or deletes one step's proposed learnings, as the review of learnings
 * (`kit:knowledge/review-learnings`) does: keep adds its notes to
 * `learnings/accepted/`, each in the folder of its scope, where agents
 * read them, and both take the file out of `learnings/proposed/`. A file
 * with no scope, kept for the project, goes whole. It holds the folder as a step does, so the change
 * goes to the Space when it ends, and the open screens hear of it. Refuses a name that is no proposed learning, one that no longer
 * waits, one whose content cannot be fetched now, and a scope that names
 * a flow or a node the project does not have: then nothing is kept.
 *
 * A note of it can propose a change to a kept note (ADR 48). Keep then
 * retires each kept note that a note of it replaces or retires, and a
 * note that retires one is not kept. When one of those kept notes is
 * gone, Keep is refused and nothing changes.
 *
 * Refuses a Person who may not change knowledge (`access.openSpace`).
 */
export const settleLearning =
	(ports: SettleLearningPorts) =>
	async (
		actor: Actor,
		{ spaceId, projectId, id, decision, by, scope }: SettleLearning,
	): Promise<void> => {
		await ports.access.openSpace(actor, { spaceId, need: CHANGES_KNOWLEDGE });
		if (!proposedLearningOf(id)) throw learningGone();
		const hold = await ports.holds.startStep(projectId);
		try {
			const { path, content } = await proposedFile(
				id,
				(at) => ports.folder.bytes(projectId, at),
				async () => (await ports.documents.open(projectId)).entries(),
			);
			if (decision === "keep") {
				const parts = keptFileParts(new TextDecoder().decode(content), scope);
				const flows = parts.scopes.some((each) => each.kind !== "project")
					? await ports.flows.flows(projectId)
					: {};
				for (const each of parts.scopes) {
					if (!scopeExists(each, flows)) throw scopeUnknown(each);
				}
				const files: NoteFiles = {
					paths: (dir) => ports.folder.paths(projectId, dir),
					text: (at) => ports.folder.text(projectId, at),
					append: (at, text) => ports.folder.append(projectId, at, text),
					write: (at, text) => ports.folder.write(projectId, at, text),
					remove: (at) => ports.folder.remove(projectId, at),
				};
				// The kept notes it changes are found first: when one is gone, nothing is kept.
				const retires = [];
				for (const change of parts.changes) {
					for (const target of await changeTargets(files, change)) {
						retires.push({ target, replaced: change.kind === "replaces" });
					}
				}
				for (const each of parts.scopes) {
					const kept = `${acceptedLearningDir(each)}/${id}`;
					if (parts.whole) {
						await ports.folder.append(projectId, kept, content);
						continue;
					}
					const isNew = !(await ports.folder.has(projectId, kept));
					await ports.folder.append(
						projectId,
						kept,
						`${isNew ? parts.head : ""}${parts.notesOf(each)}`,
					);
				}
				for (const { target, replaced } of retires) {
					await retireKept(files, target, {
						by: by.name,
						at: ports.now(),
						replaced,
					});
				}
			}
			await ports.folder.remove(projectId, path);
		} finally {
			await hold.done();
		}
	};
