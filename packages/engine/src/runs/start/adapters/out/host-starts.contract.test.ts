import { createDb } from "@nightshift/db";
import { project } from "@nightshift/db/schema";
import { migratedDb } from "@nightshift/db/testing";
import { now } from "@nightshift/time";
import type { StartRunInput } from "../../../../contract";
import type { RunSummary } from "../../../../read";
import { ownDevice } from "../../../../testing/alone-directory";
import { appendEvent } from "../../../../testing/append-event";
import { testRunLog } from "../../../../testing/run-log";
import { insertRunRows } from "../../../../testing/run-rows";
import { localSpaceId } from "../../../../testing/test-support";
import { hostStartsContract } from "./host-starts.contract";
import { inMemoryHostStarts } from "./in-memory-host-starts";
import { relayHostStarts } from "./relay-host-starts";

hostStartsContract(
	"in memory",
	async () => {
		const hosts = inMemoryHostStarts();
		return {
			hosts,
			started: () => hosts.started,
			rowArrives: async () => {},
			eventArrives: async (runId) =>
				hosts.arrive(runId, { id: runId } as RunSummary),
			close: async () => {},
		};
	},
	() => {
		const hosts = inMemoryHostStarts();
		hosts.unreachable();
		return hosts;
	},
);

hostStartsContract(
	"over a Host's Link, on libsql in memory",
	async () => {
		const db = await migratedDb();
		const walkerId = (await ownDevice(db)).id;
		const spaceId = await localSpaceId(db);
		await db
			.insert(project)
			.values({ id: "project-1", spaceId, name: "one", folder: false });
		const log = testRunLog(db, { walkerId, dataDir: "/nowhere" });
		const started: (StartRunInput & { spaceId: string })[] = [];
		const listed = new Set<string>();
		return {
			hosts: relayHostStarts({
				db,
				log,
				relay: {
					startRun: async (input) => {
						started.push(input);
						return { runId: `run-on-host-${started.length}` };
					},
				},
				now,
				runSummary: async (_spaceId, runId) =>
					listed.has(runId) ? ({ id: runId } as RunSummary) : null,
				arrivesWithinMs: 300,
			}),
			started: () => started,
			async rowArrives(runId) {
				await insertRunRows(db, {
					id: runId,
					spaceId,
					projectId: "project-1",
					flow: "{}",
					title: "test",
					worktreePath: "",
					branch: "",
					baseRef: "",
					walkerId: "host-h",
					deviceId: "host-h",
					deviceNames: JSON.stringify({ "host-h": "Mac" }),
				});
			},
			async eventArrives(runId) {
				await appendEvent(
					db,
					{
						runId,
						type: "RunStarted",
						payload: {
							projectId: "project-1",
							flowName: "watch",
							title: "watch",
							start: "a",
							inputs: {},
						},
					},
					"host-h",
				);
				log.forget([runId]);
				listed.add(runId);
			},
			close: async () => {},
		};
	},
	() =>
		relayHostStarts({
			db: createDb({ DATABASE_URL: ":memory:" }),
			log: { events: async () => [] },
			now,
			runSummary: async () => null,
		}),
);
