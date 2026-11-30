import type { Database } from "@nightshift/db";
import { inMemoryAccess } from "../access/adapters/out/in-memory-access";
import { wireEngineAnswerCosts } from "../wire-answer-costs";

export function answerCostsOn(db: Database) {
	return wireEngineAnswerCosts({ db, access: inMemoryAccess() }).shared;
}
