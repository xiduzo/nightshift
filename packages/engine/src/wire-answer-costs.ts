import type { Database } from "@nightshift/db";
import type { Access } from "./access";
import { wireAssistant } from "./assistant";

export function wireEngineAnswerCosts(deps: {
	db: Database;
	access: Pick<Access, "openSpace">;
}) {
	const cases = wireAssistant(deps);
	return {
		keep: cases.keepAnswerCost,
		list: cases.listAnswerCosts,
		shared: cases.shared,
	};
}
