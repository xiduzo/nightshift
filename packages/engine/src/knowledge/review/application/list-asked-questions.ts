import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import {
	ASKED_LIMIT,
	ASKED_WINDOW,
	type AskedQuestion,
	askedQuestionsOf,
} from "../domain/use";
import type { KnowledgeUseLog } from "./ports";

export type ListAskedQuestionsPorts = {
	access: Pick<Access, "openSpace">;
	log: KnowledgeUseLog;
};

export type ListAskedQuestions = {
	spaceId: string;
	projectId: string;
	limit?: number;
};

export const listAskedQuestions =
	(ports: ListAskedQuestionsPorts) =>
	async (
		actor: Actor,
		{ spaceId, projectId, limit }: ListAskedQuestions,
	): Promise<AskedQuestion[]> => {
		await ports.access.openSpace(actor, { spaceId });
		return askedQuestionsOf(
			await ports.log.events(projectId, ["KnowledgeSearched"], {
				limit: ASKED_WINDOW,
			}),
			limit ?? ASKED_LIMIT,
		);
	};
