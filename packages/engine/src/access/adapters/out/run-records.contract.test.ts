import { expect, test } from "bun:test";
import { project } from "@nightshift/db/schema";
import { migratedDb } from "@nightshift/db/testing";
import { applyWalkerMoves, RUN_NOT_FOUND } from "../../../log";
import { ownDevice } from "../../../testing/alone-directory";
import { appendEvent } from "../../../testing/append-event";
import { testRunLog } from "../../../testing/run-log";
import { insertRunRows } from "../../../testing/run-rows";
import { localSpaceId, otherSpace } from "../../../testing/test-support";
import { RunNotFound } from "../../domain/refusals";
import { inMemoryRunRecords, runRecord } from "./in-memory-run-records";
import { logRunRecords } from "./log-run-records";
import { runRecordsContract } from "./run-records.contract";

runRecordsContract("in memory", async () => {
	const records = inMemoryRunRecords();
	return {
		records,
		spaceId: "space-1",
		otherSpaceId: "space-2",
		add: async ({ id, spaceId }) => records.add(runRecord({ id, spaceId })),
		moveAway: async (runId, to) => records.moveAway(runId, to),
		close: async () => {},
	};
});

runRecordsContract("over the run log, on libsql in memory", async () => {
	const db = await migratedDb();
	const deviceId = (await ownDevice(db)).id;
	const spaceId = await localSpaceId(db);
	const otherSpaceId = await otherSpace(db);
	await db.insert(project).values([
		{ id: "project-1", spaceId, name: "one", folder: false },
		{ id: "project-2", spaceId: otherSpaceId, name: "two", folder: false },
	]);
	const log = testRunLog(db, { walkerId: deviceId, dataDir: "/nowhere" });
	return {
		records: logRunRecords(log),
		spaceId,
		otherSpaceId,
		async add({ id, spaceId: space }) {
			await insertRunRows(db, {
				id,
				spaceId: space,
				projectId: space === spaceId ? "project-1" : "project-2",
				flow: "{}",
				title: "test",
				worktreePath: "",
				branch: "",
				baseRef: "",
				walkerId: deviceId,
				deviceId: deviceId,
				deviceNames: JSON.stringify({ [deviceId]: "Mac" }),
			});
		},
		async moveAway(runId, to) {
			const moved = await appendEvent(
				db,
				{
					runId,
					type: "WalkerMoved",
					payload: { from: deviceId, to, by: null },
				},
				deviceId,
			);
			await applyWalkerMoves(db, [moved]);
		},
		close: async () => {},
	};
});

test("a run that is not found has the words of the run log", () => {
	expect(new RunNotFound().message).toBe(RUN_NOT_FOUND);
});
