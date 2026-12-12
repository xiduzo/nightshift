import { beforeEach, describe, expect, test } from "bun:test";
import type { Database } from "@nightshift/db";
import {
	event,
	project,
	run,
	runFacts as storedFacts,
} from "@nightshift/db/schema";
import { migratedDb } from "@nightshift/db/testing";
import { eq } from "drizzle-orm";
import {
	createRunLog,
	getRunRow,
	type LoggedEvent,
	type RunLog,
} from "../../../../log";
import {
	flowCopiesOf,
	listedFacts,
	listFactsOfRuns,
	runFacts,
} from "../../../../read";
import { ownDevice } from "../../../../testing/alone-directory";
import { runEvents } from "../../../../testing/run-events";
import { testRunLog } from "../../../../testing/run-log";
import { insertRunRows } from "../../../../testing/run-rows";
import { localSpaceId } from "../../../../testing/test-support";

type ForeignEvent = Parameters<RunLog["ingest"]>[0][number];

const RUN = "run-with-stored-facts";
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

async function addRun(walkerId: string) {
	await insertRunRows(db, {
		id: RUN,
		spaceId,
		projectId: "p",
		flow: "{}",
		title: "t",
		worktreePath: "/w",
		branch: "b",
		baseRef: "main",
		walkerId,
		deviceId,
		deviceNames: JSON.stringify({ [deviceId]: "Mac" }),
	});
}

async function stored() {
	const [row] = await db
		.select()
		.from(storedFacts)
		.where(eq(storedFacts.runId, RUN));
	if (!row) return undefined;
	return {
		status: row.status,
		lastAt: row.lastAt,
		wakeAt: row.wakeAt,
		test: row.test,
		facts: JSON.parse(row.facts),
	};
}

async function foldedFromTheDatabase() {
	const fresh = testRunLog(db, { walkerId: deviceId, dataDir: "/nowhere" });
	const state = await fresh.state(RUN);
	const row = await getRunRow(db, RUN);
	return {
		status: state.status,
		lastAt: state.lastAt,
		wakeAt: state.sleep?.until ?? null,
		test: state.test !== null,
		facts: JSON.parse(
			JSON.stringify(listedFacts(runFacts(state), () => flowCopiesOf(row))),
		),
	};
}

function lifecycle() {
	const b = runEvents(RUN);
	b.runStarted();
	b.stepStarted("s1", "write");
	b.sessionStarted("s1", "x1");
	b.harness("s1", "x1", "h1", "opus");
	b.sessionEnded("s1", "x1", "finished", 0.25);
	b.stepEnded("s1", "pass", {}, 0.25);
	b.edge("e1", "write", "gate");
	b.stepStarted("s2", "gate");
	b.gateOpened("s2");
	b.stepEnded("s2", "pass", { choice: "approve" });
	b.edge("e2", "gate", "check");
	b.stepStarted("s3", "check");
	b.waitStarted("s3", { until: 4_000_000_000_000 });
	b.waitEnded("s3");
	b.stepEnded("s3", "fail");
	b.stepStarted("s4", "call", 1, { nodeType: "call" });
	b.push("FlowCalled", { flow: "inner", inputs: {} }, { stepId: "s4" });
	b.stepEnded("s4", "pass");
	b.push("RunWarned", { kind: "stalled", message: "m" });
	b.ended("failed", "check failed");
	b.resumed("check", "s3");
	b.stepReopened("s3");
	b.stepEnded("s3", "pass");
	b.ended("finished");
	return b.events;
}

const asAppend = (e: LoggedEvent) => ({
	type: e.type,
	runId: RUN,
	stepId: e.stepId,
	sessionId: e.sessionId,
	payload: e.payload,
});

const asForeign = (e: LoggedEvent, at: number): ForeignEvent => ({
	spaceId,
	runId: RUN,
	stepId: e.stepId,
	sessionId: e.sessionId,
	type: e.type,
	payload: JSON.stringify(e.payload),
	at,
	walkerId: ELSEWHERE,
	walkerSeq: e.seq,
});

describe("the list facts the run log stores", () => {
	test("match a fold of the run's events after every kind of event it appends", async () => {
		await addRun(deviceId);
		expect(await stored()).toBeUndefined();
		for (const e of lifecycle()) {
			await log.append(asAppend(e) as never);
			expect({ type: e.type, ...(await stored()) }).toEqual({
				type: e.type,
				...(await foldedFromTheDatabase()),
			});
		}
		expect((await stored())?.status).toBe("finished");
	});

	test("match a fold of the run's events after each ingest, also when an ingest repeats events", async () => {
		await addRun(ELSEWHERE);
		const events = lifecycle();
		const batches = [
			events.slice(0, 5),
			events.slice(3, 10),
			events.slice(10, 16),
			events.slice(0, 16),
			events.slice(16),
		];
		for (const batch of batches) {
			await log.ingest(batch.map((e) => asForeign(e, 1_000 + e.seq)));
			expect(await stored()).toEqual(await foldedFromTheDatabase());
		}
		expect((await stored())?.status).toBe("finished");
	});

	test("are written for an ingest that brings its run row with it", async () => {
		await addRun(ELSEWHERE);
		const events = lifecycle().slice(0, 9);
		await log.ingest(
			events.map((e) => asForeign(e, 2_000 + e.seq)),
			{ runs: new Map([[RUN, { flow: "{}", bodyFlows: "{}" }]]) },
		);
		expect(await stored()).toEqual(await foldedFromTheDatabase());
		expect((await stored())?.status).toBe("waiting");
	});

	test("are filled once for runs whose events came without them", async () => {
		await addRun(deviceId);
		for (const e of lifecycle().slice(0, 10))
			await log.append(asAppend(e) as never);
		await db.delete(storedFacts);
		const restarted = testRunLog(db, {
			walkerId: deviceId,
			dataDir: "/nowhere",
		});
		expect(await restarted.filled()).toBe(1);
		expect(await stored()).toEqual(await foldedFromTheDatabase());
		expect(await restarted.filled()).toBe(1);
		const again = testRunLog(db, { walkerId: deviceId, dataDir: "/nowhere" });
		expect(await again.filled()).toBe(0);
	});

	test("are filled again for every run when their version changes", async () => {
		await addRun(deviceId);
		for (const e of lifecycle().slice(0, 10))
			await log.append(asAppend(e) as never);
		expect(await log.filled()).toBe(0);
		const current = listFactsOfRuns();
		const facts = { ...current, version: current.version + 1 };
		const updated = createRunLog(db, {
			walkerId: deviceId,
			dataDir: "/nowhere",
			facts,
		});
		expect(await updated.filled()).toBe(1);
		const [row] = await db
			.select({ version: storedFacts.version })
			.from(storedFacts)
			.where(eq(storedFacts.runId, RUN));
		expect(row?.version).toBe(current.version + 1);
		const again = createRunLog(db, {
			walkerId: deviceId,
			dataDir: "/nowhere",
			facts,
		});
		expect(await again.filled()).toBe(0);
	});

	test("a fill lets a waiting timer run before it ends", async () => {
		await addRun(deviceId);
		for (const e of lifecycle().slice(0, 10))
			await log.append(asAppend(e) as never);
		await db.delete(storedFacts);
		const restarted = testRunLog(db, {
			walkerId: deviceId,
			dataDir: "/nowhere",
		});
		let timerRan = false;
		setTimeout(() => {
			timerRan = true;
		}, 0);
		const filled = restarted.filled().then(() => timerRan);
		expect(await filled).toBe(true);
	});

	test("are dropped with their run", async () => {
		await addRun(deviceId);
		await log.append(asAppend(lifecycle()[0] as LoggedEvent) as never);
		expect(await stored()).toBeDefined();
		await db.batch([
			db.delete(event).where(eq(event.runId, RUN)),
			db.delete(run).where(eq(run.id, RUN)),
		]);
		expect(await stored()).toBeUndefined();
	});
});
