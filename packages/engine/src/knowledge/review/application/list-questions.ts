import { type KnowledgeQuestion, questionKey } from "../domain/questions";
import type { AskedQuestion } from "../domain/use";
import type { listAskedQuestions } from "./list-asked-questions";
import type { readQuestionSet } from "./read-question-set";

export type ListQuestionsPorts = {
	asked: ReturnType<typeof listAskedQuestions>;
	questionSet: ReturnType<typeof readQuestionSet>;
};

export type ListQuestions = { projectId: string; limit?: number };

type AskedQuestionWithAnswers = AskedQuestion & {
	answers: string[] | null;
};

export type KnowledgeQuestions = {
	asked: AskedQuestionWithAnswers[];
	set: KnowledgeQuestion[];
};

export const listQuestions =
	(ports: ListQuestionsPorts) =>
	async ({ projectId, limit }: ListQuestions): Promise<KnowledgeQuestions> => {
		const [asked, set] = await Promise.all([
			ports.asked({ projectId, ...(limit !== undefined ? { limit } : {}) }),
			ports.questionSet({ projectId }),
		]);
		const answers = new Map(
			set.map((question) => [questionKey(question.query), question.answers]),
		);
		return {
			asked: asked.map((question) => ({
				...question,
				answers: answers.get(questionKey(question.query)) ?? null,
			})),
			set,
		};
	};
