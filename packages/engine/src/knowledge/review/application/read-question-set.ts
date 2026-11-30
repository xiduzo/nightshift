import type { KnowledgeReconciler } from "../../sync";
import { type KnowledgeQuestion, parseQuestions } from "../domain/questions";
import type { QuestionSetFile } from "./ports";

export type ReadQuestionSetPorts = {
	questions: Pick<QuestionSetFile, "read">;
	holds: Pick<KnowledgeReconciler, "startStep">;
};

export type ReadQuestionSet = { projectId: string };

export const readQuestionSet =
	(ports: ReadQuestionSetPorts) =>
	async ({ projectId }: ReadQuestionSet): Promise<KnowledgeQuestion[]> => {
		const hold = await ports.holds.startStep(projectId);
		try {
			return parseQuestions(await ports.questions.read(projectId));
		} finally {
			await hold.done();
		}
	};
