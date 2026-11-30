import { randomUUID } from "node:crypto";
import type { Database } from "@nightshift/db";
import type { Access } from "../access";
import { drizzleAnswerCostShare } from "./adapters/out/drizzle-answer-cost-share";
import { drizzleAnswerCostStore } from "./adapters/out/drizzle-answer-cost-store";
import { keepAnswerCost } from "./application/keep-answer-cost";
import { listAnswerCosts } from "./application/list-answer-costs";
import type { AnswerCostShare } from "./application/ports";

export type AssistantDeps = {
	db: Database;
	access: Pick<Access, "openSpace">;
};

export type Assistant = {
	keepAnswerCost: ReturnType<typeof keepAnswerCost>;
	listAnswerCosts: ReturnType<typeof listAnswerCosts>;
	shared: AnswerCostShare;
};

export function wireAssistant(deps: AssistantDeps): Assistant {
	const ports = {
		access: deps.access,
		answerCostStore: drizzleAnswerCostStore(deps.db),
		newKey: () => randomUUID(),
	};
	return {
		keepAnswerCost: keepAnswerCost(ports),
		listAnswerCosts: listAnswerCosts(ports),
		shared: drizzleAnswerCostShare(deps.db),
	};
}
