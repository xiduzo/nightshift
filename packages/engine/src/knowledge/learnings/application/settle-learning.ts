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

export type SettleLearning = {
	spaceId: string;
	projectId: string;
	id: string;
	decision: "keep" | "delete";
	by: NotePerson;
	scope?: LearningScope;
};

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
