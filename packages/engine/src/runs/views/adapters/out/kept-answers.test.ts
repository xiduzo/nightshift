import { beforeEach, describe, expect, test } from "bun:test";
import type { Database } from "@nightshift/db";
import { event, project, run, step } from "@nightshift/db/schema";
import { migratedDb } from "@nightshift/db/testing";
import { eq } from "drizzle-orm";
import { createRunBus, type RunLog } from "../../../../log";
import { ownDevice } from "../../../../testing/alone-directory";
import { testRunLog } from "../../../../testing/run-log";
import { insertRunRows } from "../../../../testing/run-rows";
import { localSpaceId } from "../../../../testing/test-support";
import type { RunViews } from "../../application/ports";
import { drizzleRunViews } from "./drizzle-run-views";

let db: Database;
let log: RunLog;
let views: RunViews;
let spaceId: string;
let deviceId: string;

async function addRun(id: string) {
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
		deviceId,
		deviceNames: JSON.stringify({ [deviceId]: "Mac" }),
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

async function openGate(runId: string, stepId: string) {
	await log.append({
		type: "StepStarted",
		runId,
		stepId,
		payload: {
			nodeId: "a",
			nodeType: "decision",
			visit: 1,
			transcriptPath: `/t/${stepId}`,
			deviceId: "d1",
			logPath: null,
		},
	});
	await log.append({
		type: "GateOpened",
		runId,
		stepId,
		payload: { question: "Go on?", choices: [{ name: "yes" }, { name: "no" }] },
	});
}

async function answer(runId: string, stepId: string, label: string) {
	await log.append({
		type: "Scored",
		runId,
		stepId,
		payload: { score: "gate_decision", value: 1, label, by: "person" },
	});
	await log.append({
		type: "StepEnded",
		runId,
		stepId,
		payload: { outcome: label, outputs: {}, error: null },
	});
}

async function removeRun(id: string) {
	await db.batch([
		db.delete(step).where(eq(step.runId, id)),
		db.delete(event).where(eq(event.runId, id)),
		db.delete(run).where(eq(run.id, id)),
	]);
	log.forget([id]);
}

const answers = async (space = spaceId) =>
	(await views.listAnsweredGates(space, 0)).map((gate) => [
		gate.spaceId,
		gate.runId,
		gate.stepId,
		gate.answer,
	]);

beforeEach(async () => {
	db = await migratedDb();
	deviceId = (await ownDevice(db)).id;
	spaceId = await localSpaceId(db);
	await db.insert(project).values({ id: "p", spaceId, name: "p" });
	log = testRunLog(db, { walkerId: deviceId, dataDir: "/nowhere" });
	views = drizzleRunViews({
		db,
		log,
		bus: createRunBus(),
		deviceId,
		harnessOf: () => undefined,
		walkers: async (_spaceId, ids) =>
			new Map(ids.map((id) => [id, { id, name: null, thisDevice: true }])),
		pendingCommands: async () => new Map(),
		stepEntries: async function* () {},
		ownEntries: async () => [],
	});
	await addRun("r1");
});

describe("the answered Gates of a Space, read again", () => {
	test("a Gate answered after a read is in the next read", async () => {
		await openGate("r1", "s1");
		await answer("r1", "s1", "yes");
		expect(await answers()).toEqual([[spaceId, "r1", "s1", "yes"]]);

		await openGate("r1", "s2");
		expect(await answers()).toEqual([[spaceId, "r1", "s1", "yes"]]);
		await answer("r1", "s2", "no");
		expect((await answers()).map(([, , step]) => step).sort()).toEqual([
			"s1",
			"s2",
		]);
	});

	test("a run removed and made again shows its new answers", async () => {
		await openGate("r1", "s1");
		await answer("r1", "s1", "yes");
		expect(await answers()).toEqual([[spaceId, "r1", "s1", "yes"]]);

		await removeRun("r1");
		await addRun("r1");
		await openGate("r1", "s1");
		await answer("r1", "s1", "no");
		expect(await answers()).toEqual([[spaceId, "r1", "s1", "no"]]);

		await removeRun("r1");
		expect(await answers()).toEqual([]);
	});

	test("a run moved to another Space leaves the first and shows in the other", async () => {
		await openGate("r1", "s1");
		await answer("r1", "s1", "yes");
		expect(await answers()).toEqual([[spaceId, "r1", "s1", "yes"]]);

		await db.update(run).set({ spaceId: "other" }).where(eq(run.id, "r1"));
		expect(await answers()).toEqual([]);
		expect(await answers("other")).toEqual([["other", "r1", "s1", "yes"]]);

		await openGate("r1", "s2");
		await answer("r1", "s2", "no");
		expect((await answers("other")).map(([, , step]) => step).sort()).toEqual([
			"s1",
			"s2",
		]);
		expect(await answers()).toEqual([]);
	});
});
