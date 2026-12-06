import { beforeEach, describe, expect, test } from "bun:test";
import type { Database } from "@nightshift/db";
import { project, runFacts } from "@nightshift/db/schema";
import { migratedDb } from "@nightshift/db/testing";
import type { EngineEventType, EnginePayloads } from "../log";
import { appendEvent } from "../testing/append-event";
import { testRunLog } from "../testing/run-log";
import { insertRunRows } from "../testing/run-rows";
import { localSpaceId } from "../testing/test-support";
import { trackHeldLeases } from "./tracking";

const HERE = "this-computer";
const FAR = "device-far";

type Spec = { type: EngineEventType; payload: unknown };

const STARTED: Spec = {
	type: "RunStarted",
	payload: { projectId: "project-1", flowName: null, title: "t", start: "a" },
};
const took = (name: string): Spec => ({
	type: "LeaseTaken",
	payload: { name, nodeId: "lock", ttlMinutes: 10, scope: null },
});
const released = (name: string): Spec => ({
	type: "LeaseReleased",
	payload: { name, why: "scope" },
});
const ended = (status: "finished" | "interrupted"): Spec => ({
	type: "RunEnded",
	payload: { status, reason: null, endReason: "_OTHER" },
});

describe("trackHeldLeases", () => {
	let db: Database;
	let spaceId: string;

	beforeEach(async () => {
		db = await migratedDb();
		spaceId = await localSpaceId(db);
		await db
			.insert(project)
			.values({ id: "project-1", spaceId, name: "one", folder: false });
	});

	async function addRun(id: string, events: readonly Spec[], walkerId = HERE) {
		await insertRunRows(db, {
			id,
			spaceId,
			projectId: "project-1",
			flow: "{}",
			title: id,
			worktreePath: "",
			branch: "",
			baseRef: "",
			walkerId,
			deviceId: walkerId,
			deviceNames: "{}",
		});
		for (const e of events) {
			await appendEvent(
				db,
				{
					runId: id,
					type: e.type,
					payload: e.payload as EnginePayloads[EngineEventType],
				},
				walkerId,
			);
		}
	}

	async function tracked() {
		const calls: { runId: string; spaceId: string; names: string[] }[] = [];
		await trackHeldLeases({
			db,
			log: testRunLog(db, { walkerId: HERE, dataDir: "/nowhere" }),
			keeper: {
				track: (runId, spaceId, names) => {
					if (names.length > 0)
						calls.push({ runId, spaceId, names: [...names] });
				},
			},
		});
		return calls.sort((a, b) => a.runId.localeCompare(b.runId));
	}

	async function seed() {
		await addRun("open", [STARTED, took("deploy"), took("db")]);
		await addRun("released", [STARTED, took("deploy"), released("deploy")]);
		await addRun("finished", [STARTED, took("deploy"), ended("finished")]);
		await addRun("interrupted", [STARTED, took("db"), ended("interrupted")]);
		await addRun("far", [STARTED, took("deploy")], FAR);
	}

	const HELD = () => [
		{ runId: "interrupted", spaceId, names: ["db"] },
		{ runId: "open", spaceId, names: ["deploy", "db"] },
	];

	test("the leases of open runs and of runs that ended interrupted are kept, here only", async () => {
		await seed();
		expect(await tracked()).toEqual(HELD());
	});

	test("on the first start after an update, runs without list facts give the same leases", async () => {
		await seed();
		await db.delete(runFacts);
		expect(await tracked()).toEqual(HELD());
	});
});
