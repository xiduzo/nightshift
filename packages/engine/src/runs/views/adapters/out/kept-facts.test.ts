import { beforeEach, describe, expect, test } from "bun:test";
import type { Database } from "@nightshift/db";
import { project, runFacts as storedFacts } from "@nightshift/db/schema";
import { migratedDb } from "@nightshift/db/testing";
import { inArray } from "drizzle-orm";
import type { LoggedEvent, RunLog } from "../../../../log";
import { ownDevice } from "../../../../testing/alone-directory";
import { runEvents } from "../../../../testing/run-events";
import { testRunLog } from "../../../../testing/run-log";
import { insertRunRows } from "../../../../testing/run-rows";
import { localSpaceId } from "../../../../testing/test-support";
import { keptFacts } from "./kept-facts";

const ELSEWHERE = "walker-elsewhere";

let db: Database;
let deviceId: string;
let spaceId: string;
let log: RunLog;

beforeEach(async () => {
	db = await migratedDb();
	deviceId = (await ownDevice(db)).id;
	spaceId = await localSpaceId(db);
	await db.insert(project).values({ id: "p", spaceId, name: "p" });
	log = testRunLog(db, { walkerId: deviceId, dataDir: "/nowhere" });
});

async function addRuns(ids: readonly string[], walkerId = deviceId) {
	await insertRunRows(
		db,
		ids.map((id) => ({
			id,
			spaceId,
			projectId: "p",
			flow: "{}",
			title: id,
			worktreePath: "/w",
			branch: "b",
			baseRef: "main",
			walkerId,
			deviceId,
			deviceNames: JSON.stringify({ [deviceId]: "Mac" }),
		})),
	);
}

function started(runId: string) {
	const b = runEvents(runId);
	b.runStarted();
	b.stepStarted("s1", "write");
	return b;
}

async function append(runId: string, events: readonly LoggedEvent[]) {
	for (const e of events) {
		await log.append({
			type: e.type,
			runId,
			stepId: e.stepId,
			sessionId: e.sessionId,
			payload: e.payload,
		} as never);
	}
}

async function storedNow(ids: readonly string[]) {
	const rows = await db
		.select({ runId: storedFacts.runId, facts: storedFacts.facts })
		.from(storedFacts)
		.where(inArray(storedFacts.runId, [...ids]));
	return new Map(rows.map((row) => [row.runId, JSON.parse(row.facts)]));
}

describe("the list facts a run view keeps", () => {
	test("are the stored facts after an append, an ingest and a fill since the last read", async () => {
		await addRuns(["here"]);
		await addRuns(["there"], ELSEWHERE);
		const here = started("here");
		const there = started("there");
		await append("here", here.events);
		await log.ingest(
			there.events.map((e) => ({
				spaceId,
				runId: "there",
				stepId: e.stepId,
				sessionId: e.sessionId,
				type: e.type,
				payload: JSON.stringify(e.payload),
				at: 1_000 + e.seq,
				walkerId: ELSEWHERE,
				walkerSeq: e.seq,
			})),
		);
		const facts = keptFacts(db);
		const ids = ["here", "there"];
		expect(await facts(ids)).toEqual(await storedNow(ids));

		here.stepEnded("s1", "pass");
		here.ended("finished");
		await append("here", here.events.slice(-2));
		const later = await facts(ids);
		expect(later.get("here")?.status).toBe("finished");
		expect(later).toEqual(await storedNow(ids));

		const next = runEvents("there");
		next.ended("failed", "check failed");
		await log.ingest([
			{
				spaceId,
				runId: "there",
				stepId: null,
				sessionId: null,
				type: "RunEnded",
				payload: JSON.stringify(next.events[0]?.payload),
				at: 5_000,
				walkerId: ELSEWHERE,
				walkerSeq: there.events.length + 1,
			},
		]);
		expect((await facts(ids)).get("there")?.status).toBe("failed");

		await db.delete(storedFacts);
		await testRunLog(db, { walkerId: deviceId, dataDir: "/nowhere" }).filled();
		expect(await facts(ids)).toEqual(await storedNow(ids));
	});

	test("read right when a read holds more runs than it keeps", async () => {
		const ids = ["r1", "r2", "r3", "r4", "r5"];
		await addRuns(ids);
		for (const id of ids) await append(id, started(id).events);
		const facts = keptFacts(db, 2);
		expect(await facts(ids)).toEqual(await storedNow(ids));
		const r4 = runEvents("r4");
		r4.ended("stopped", "stopped");
		await append("r4", r4.events);
		const again = await facts(ids);
		expect(again.get("r4")?.status).toBe("stopped");
		expect(again).toEqual(await storedNow(ids));
	});

	test("leave out a run with no stored facts", async () => {
		await addRuns(["quiet", "busy"]);
		await append("busy", started("busy").events);
		const found = await keptFacts(db)(["quiet", "busy"]);
		expect([...found.keys()]).toEqual(["busy"]);
	});
});
