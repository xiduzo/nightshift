import type { Database } from "@nightshift/db";
import { wireAccess } from "./access";
import { memberRole, type SpaceDocuments } from "./documents";
import type { RunLog } from "./log";

export function wireEngineAccess(deps: {
	db: Database;
	log: RunLog;
	documents: Pick<SpaceDocuments, "open">;
}) {
	const access = wireAccess({
		log: deps.log,
		members: {
			db: deps.db,
			documentRole: async (spaceId, personId) =>
				memberRole(await deps.documents.open(spaceId), personId),
		},
	});
	return { ...access, runs: { open: access.openRun } };
}
