import type { Database } from "@nightshift/db";
import { project } from "@nightshift/db/schema";
import { eq } from "drizzle-orm";
import { runPlaceOf } from "../log/history/history";
import { drizzleProjectStore } from "../projects/keep/adapters/out/drizzle-project-store";
import { deviceRowsOf } from "../wire-peers";

export function deviceRowsOn(db: Database) {
	const store = drizzleProjectStore({
		db,
		deviceId: async () => {
			throw new Error("The Device rows read no Device of this computer.");
		},
	});
	return deviceRowsOf(db, () => ({
		forget: store.forgetClones,
		adopt: store.adoptClones,
	}));
}

export function placesOn(db: Database) {
	return {
		async spaceOf(projectId: string) {
			const [kept] = await db
				.select({ spaceId: project.spaceId })
				.from(project)
				.where(eq(project.id, projectId));
			return kept?.spaceId ?? null;
		},
		runPlace: (runId: string) => runPlaceOf(db, runId),
	};
}
