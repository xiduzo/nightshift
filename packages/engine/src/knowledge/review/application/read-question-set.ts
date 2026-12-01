import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import type { KnowledgeReconciler } from "../../sync";
import { type KnowledgeQuestion, parseQuestions } from "../domain/questions";
import type { QuestionSetFile } from "./ports";

export type ReadQuestionSetPorts = {
	access: Pick<Access, "openSpace">;
	questions: Pick<QuestionSetFile, "read">;
	holds: Pick<KnowledgeReconciler, "startStep">;
};

export type ReadQuestionSet = { spaceId: string; projectId: string };

export const readQuestionSet =
	(ports: ReadQuestionSetPorts) =>
	async (
		actor: Actor,
		{ spaceId, projectId }: ReadQuestionSet,
	): Promise<KnowledgeQuestion[]> => {
		await ports.access.openSpace(actor, { spaceId });
		const hold = await ports.holds.startStep(projectId);
		try {
			return parseQuestions(await ports.questions.read(projectId));
		} finally {
			await hold.done();
		}
	};
