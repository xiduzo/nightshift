import { project } from "@nightshift/db/schema";
import { migratedDb } from "@nightshift/db/testing";
import type { EnginePayloads } from "../../../../log";
import { createRunBus } from "../../../../log";
import { ownDevice } from "../../../../testing/alone-directory";
import { testRunLog } from "../../../../testing/run-log";
import { insertRunRows } from "../../../../testing/run-rows";
import { localSpaceId } from "../../../../testing/test-support";
import { inMemoryRunFacts } from "./in-memory-run-facts";
import { logRunFacts } from "./log-run-facts";
import { runFactsContract } from "./run-facts.contract";

const STARTED = {
	projectId: "project-1",
	flowName: "night",
	title: "night",
	start: "work",
	stopAt: null,
	inputs: {},
} satisfies EnginePayloads["RunStarted"];

runFactsContract("in memory", async () => {
	const facts = inMemoryRunFacts("device-here");
	await facts.append({ runId: "run-1", type: "RunStarted", payload: STARTED });
	return {
		facts,
		runId: "run-1",
		walkerId: "device-here",
		watch: (runId, listener) => facts.watch(runId, listener),
		close: async () => {},
	};
});

runFactsContract(
	"over the run log and the run bus, on libsql in memory",
	async () => {
		const db = await migratedDb();
		const deviceId = (await ownDevice(db)).id;
		const spaceId = await localSpaceId(db);
		await db
			.insert(project)
			.values({ id: "project-1", spaceId, name: "one", folder: false });
		await insertRunRows(db, {
			id: "run-1",
			spaceId,
			projectId: "project-1",
			flow: "{}",
			title: "night",
			worktreePath: "",
			branch: "",
			baseRef: "",
			walkerId: deviceId,
			deviceId: deviceId,
			deviceNames: JSON.stringify({ [deviceId]: "Mac" }),
		});
		const log = testRunLog(db, { walkerId: deviceId, dataDir: "/nowhere" });
		await log.append({ runId: "run-1", type: "RunStarted", payload: STARTED });
		const bus = createRunBus();
		return {
			facts: logRunFacts({ log, bus }),
			runId: "run-1",
			walkerId: deviceId,
			watch: (runId, listener) => bus.subscribe(runId, () => listener()),
			close: async () => {},
		};
	},
);
