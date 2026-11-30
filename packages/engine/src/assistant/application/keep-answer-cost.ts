import type { AnswerCost } from "../domain/answer-costs";
import type { AnswerCostStore } from "./ports";

export type KeepAnswerCostPorts = {
	answerCostStore: Pick<AnswerCostStore, "add">;
	newKey: () => string;
};

export const keepAnswerCost =
	(ports: KeepAnswerCostPorts) =>
	async (request: AnswerCost): Promise<void> => {
		await ports.answerCostStore.add({ ...request, key: ports.newKey() });
	};
