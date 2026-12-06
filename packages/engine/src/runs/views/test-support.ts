import { organization, project } from "@nightshift/db/schema";
import { migratedDb } from "@nightshift/db/testing";
import { asDate } from "@nightshift/time";
import { inMemoryAccess } from "../../access/adapters/out/in-memory-access";
import type { RunRecord } from "../../access/application/open-run";
import {
	createRunBus,
	type EngineEventType,
	type EnginePayloads,
} from "../../log";
import { testRunLog } from "../../testing/run-log";
import { insertRunRows } from "../../testing/run-rows";
import {
	type DrizzleRunViewsDeps,
	drizzleRunViews,
} from "./adapters/out/drizzle-run-views";
import { inMemoryPrivatePaths } from "./adapters/out/in-memory-neighbours";

export type ViewNeighbours = Pick<
	DrizzleRunViewsDeps,
	"walkers" | "pendingCommands" | "stepEntries" | "ownEntries"
>;

export type RunEvent<T extends EngineEventType = EngineEventType> = {
	type: T;
	payload: EnginePayloads[T];
	runId: string;
	stepId?: string | null;
};

export async function viewsPorts(given: Partial<ViewNeighbours> = {}) {
	const access = inMemoryAccess();
	const db = await migratedDb();
	const deviceId = "this-computer";
	const bus = createRunBus();
	const log = testRunLog(db, { walkerId: deviceId, dataDir: "/nowhere" });
	const views = drizzleRunViews({
		db,
		log,
		bus,
		deviceId,
		harnessOf: () => undefined,
		walkers: async (_spaceId, ids) =>
			new Map(
				ids.map((id) => [id, { id, name: null, thisDevice: id === deviceId }]),
			),
		pendingCommands: async () => new Map(),
		stepEntries: async function* () {},
		ownEntries: async () => [],
		...given,
	});
	return {
		views,
		append: (event: RunEvent) => log.append(event),
		paths: inMemoryPrivatePaths(),
		access,
		openRun: access.openRun,
		openSpace: access.openSpace,
		async addRun(row: RunRecord) {
			const { spaceId, projectId } = row;
			await db
				.insert(organization)
				.values({ id: spaceId, name: "", slug: spaceId, createdAt: asDate(0) })
				.onConflictDoNothing();
			await db
				.insert(project)
				.values({ id: projectId, spaceId, name: projectId })
				.onConflictDoNothing();
			await insertRunRows(db, row);
			access.runs.add(row);
		},
	};
}
