import type { Access } from "../../access";
import type { Actor } from "../../contract";
import type { AnswerCost } from "../domain/answer-costs";
import type { AnswerCostStore } from "./ports";

export type ListAnswerCostsPorts = {
	access: Pick<Access, "openSpace">;
	answerCostStore: Pick<AnswerCostStore, "list">;
};

export type ListAnswerCosts = { spaceId: string; since?: number };

export const listAnswerCosts =
	(ports: ListAnswerCostsPorts) =>
	async (actor: Actor, request: ListAnswerCosts): Promise<AnswerCost[]> => {
		await ports.access.openSpace(actor, { spaceId: request.spaceId });
		const kept = await ports.answerCostStore.list(
			request.spaceId,
			request.since,
		);
		return kept.map(({ key: _, ...cost }) => cost);
	};
