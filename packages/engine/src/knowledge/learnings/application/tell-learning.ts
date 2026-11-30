import type { Permissions } from "@nightshift/auth";
import {
	type LearningScope,
	learningNotes,
	PROJECT_SCOPE,
	proposedLearningOf,
	toldLearningFileName,
} from "@nightshift/flows";
import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import { type ScopeFlows, scopeExists, scopeUnknown } from "../../kept";
import type { KnowledgeDocuments, KnowledgeReconciler } from "../../sync";
import { acceptNote, proposedFile } from "../domain/proposed";
import {
	emptyNote,
	learningGone,
	type NotePerson,
	noteIn,
	type WaitingNote,
} from "../domain/waiting";
import type { LearningFolder } from "./ports";

const CHANGES_KNOWLEDGE: Permissions = { run: ["start"] };

export type TellLearningPorts = {
	access: Pick<Access, "openSpace">;
	folder: Pick<LearningFolder, "has" | "text" | "append" | "write" | "remove">;
	flows: ScopeFlows;
	documents: Pick<KnowledgeDocuments, "open">;
	holds: Pick<KnowledgeReconciler, "startStep">;
	now: () => number;
};

export type TellLearning = {
	spaceId: string;
	projectId: string;
	note: string;
	by: NotePerson;
	replaces?: WaitingNote;
	scope?: LearningScope;
};

export const tellLearning =
	(ports: TellLearningPorts) =>
	async (
		actor: Actor,
		{
			spaceId,
			projectId,
			note,
			by,
			replaces,
			scope = PROJECT_SCOPE,
		}: TellLearning,
	): Promise<void> => {
		await ports.access.openSpace(actor, { spaceId, need: CHANGES_KNOWLEDGE });
		if (learningNotes([note]).length === 0) throw emptyNote();
		if (replaces && !proposedLearningOf(replaces.id)) throw learningGone();
		if (
			scope.kind !== "project" &&
			!scopeExists(scope, await ports.flows.flows(projectId))
		) {
			throw scopeUnknown(scope);
		}
		const hold = await ports.holds.startStep(projectId);
		try {
			const file = replaces
				? await proposedFile(
						replaces.id,
						(at) => ports.folder.text(projectId, at),
						async () => (await ports.documents.open(projectId)).entries(),
					)
				: null;
			const replaced =
				file && replaces
					? { path: file.path, ...noteIn(file.content, replaces) }
					: null;
			await acceptNote(
				{
					has: (at) => ports.folder.has(projectId, at),
					append: (at, text) => ports.folder.append(projectId, at, text),
				},
				toldLearningFileName(by.id),
				note,
				{ how: "told", by, at: ports.now(), scope },
			);
			if (replaced) {
				await (replaced.rest.notes === 0
					? ports.folder.remove(projectId, replaced.path)
					: ports.folder.write(projectId, replaced.path, replaced.rest.text));
			}
		} finally {
			await hold.done();
		}
	};
