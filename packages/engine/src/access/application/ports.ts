import type { Permissions } from "@nightshift/auth";
import type { PersonActor } from "../../contract";
import type { RunRecord } from "./open-run";

export type RunRecords = {
	find(runId: string): Promise<RunRecord | null>;
	walkedHere(run: Pick<RunRecord, "walkerId">): Promise<boolean>;
};

export type SpaceMembers = {
	may(
		spaceId: string,
		person: PersonActor,
		need: Permissions,
	): Promise<"yes" | "no" | "not-a-member">;
};
