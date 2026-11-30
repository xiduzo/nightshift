import {
	ASKED_LIMIT,
	ASKED_WINDOW,
	type AskedQuestion,
	askedQuestionsOf,
} from "../domain/use";
import type { KnowledgeUseLog } from "./ports";

export type ListAskedQuestionsPorts = {
	log: KnowledgeUseLog;
};

export type ListAskedQuestions = { projectId: string; limit?: number };

export const listAskedQuestions =
	(ports: ListAskedQuestionsPorts) =>
	async ({ projectId, limit }: ListAskedQuestions): Promise<AskedQuestion[]> =>
		askedQuestionsOf(
			await ports.log.events(projectId, ["KnowledgeSearched"], {
				limit: ASKED_WINDOW,
			}),
			limit ?? ASKED_LIMIT,
		);
