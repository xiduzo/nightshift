import { expect, test } from "bun:test";
import { project } from "@nightshift/db/schema";
import { migratedDb } from "@nightshift/db/testing";
import { asDate } from "@nightshift/time";
import { createRunBus } from "../../log";
import { ownDevice } from "../../testing/alone-directory";
import { testRunLog } from "../../testing/run-log";
import { insertRunRows } from "../../testing/run-rows";
import { localSpaceId } from "../../testing/test-support";
import { wireViews } from "./wire";

const unused = () => {
	throw new Error("This call asks no neighbour.");
};

test("readRunTrace gives the run of its id, over the database and the run log", async () => {
	const db = await migratedDb();
	const deviceId = (await ownDevice(db)).id;
	const spaceId = await localSpaceId(db);
	const log = testRunLog(db, { walkerId: deviceId, dataDir: "/nowhere" });
	await db.insert(project).values({ id: "p", spaceId, name: "p" });
	for (const id of ["r1", "r2"]) {
		await insertRunRows(db, {
			id,
			spaceId,
			projectId: "p",
			flow: "{}",
			title: id,
			worktreePath: "",
			branch: "",
			baseRef: "",
			walkerId: deviceId,
			deviceId: deviceId,
			deviceNames: JSON.stringify({ [deviceId]: "Mac" }),
			createdAt: asDate(1_000),
		});
		await log.append({
			type: "RunStarted",
			runId: id,
			payload: {
				projectId: "p",
				flowName: "f",
				title: id,
				start: "a",
				inputs: {},
			},
		});
	}
	const views = wireViews({
		db,
		log,
		bus: createRunBus(),
		deviceId,
		harnessOf: () => undefined,
		walkers: unused,
		pendingCommands: unused,
		stepEntries: unused,
		ownEntries: unused,
		pathsFor: unused,
		access: { openRun: unused, openSpace: unused },
	});
	expect(await views.readRunTrace({ runId: "r2" })).toMatchObject({
		runId: "r2",
	});
	expect(await views.readRunTrace({ runId: "nobody-has-it" })).toBeNull();
});
