import type { Database } from "@nightshift/db";
import type { RunLog } from "../../../../log";
import {
	flowCopiesOf,
	gitAuthorOf,
	listedFacts,
	namesOf,
	runFacts,
	toSummary,
} from "../../../../read";
import type { Starters } from "../../application/ports";

export type ReadStartersDeps = {
	db: Database;
	log: Pick<RunLog, "state">;
	selfName: string;
	memberName?(spaceId: string, personId: string): Promise<string | null>;
};

export function readStarters(deps: ReadStartersDeps): Starters {
	const { db, log, selfName, memberName } = deps;
	return {
		gitAuthor: (personId) => gitAuthorOf(db, personId),
		async summary(row, device) {
			const walkerId = row.walkerId;
			return toSummary(
				row,
				listedFacts(runFacts(await log.state(row.id)), () => flowCopiesOf(row)),
				await namesOf(
					db,
					[row.startedBy],
					memberName && ((personId) => memberName(row.spaceId, personId)),
				),
				{ id: walkerId, name: selfName, thisDevice: true },
				{
					id: device.id,
					name: device.id === walkerId ? selfName : device.name,
					thisDevice: device.id === walkerId,
				},
			);
		},
	};
}
