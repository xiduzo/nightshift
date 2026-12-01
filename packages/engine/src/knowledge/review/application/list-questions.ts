import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import { type KnowledgeQuestion, questionKey } from "../domain/questions";
import type { AskedQuestion } from "../domain/use";
import type { listAskedQuestions } from "./list-asked-questions";
import type { readQuestionSet } from "./read-question-set";

export type ListQuestionsPorts = {
	access: Pick<Access, "openSpace">;
	asked: ReturnType<typeof listAskedQuestions>;
	questionSet: ReturnType<typeof readQuestionSet>;
};

export type ListQuestions = {
	spaceId: string;
	projectId: string;
	limit?: number;
};

type AskedQuestionWithAnswers = AskedQuestion & {
	answers: string[] | null;
};

export type KnowledgeQuestions = {
	asked: AskedQuestionWithAnswers[];
	set: KnowledgeQuestion[];
};

export const listQuestions =
	(ports: ListQuestionsPorts) =>
	async (
		actor: Actor,
		{ spaceId, projectId, limit }: ListQuestions,
	): Promise<KnowledgeQuestions> => {
		await ports.access.openSpace(actor, { spaceId });
		const [asked, set] = await Promise.all([
			ports.asked(actor, {
				spaceId,
				projectId,
				...(limit !== undefined ? { limit } : {}),
			}),
			ports.questionSet(actor, { spaceId, projectId }),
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
