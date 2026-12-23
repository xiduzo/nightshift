import { beforeEach, describe, expect, test } from "bun:test";
import type { Database } from "@nightshift/db";
import { project, run, runFacts } from "@nightshift/db/schema";
import { migratedDb } from "@nightshift/db/testing";
import { eq } from "drizzle-orm";
import { createRunBus, type LoggedEvent, type RunLog } from "../../../../log";
import { ownDevice } from "../../../../testing/alone-directory";
import { agent, edge, flowOf } from "../../../../testing/graph";
import { runEvents } from "../../../../testing/run-events";
import { testRunLog } from "../../../../testing/run-log";
import { insertRunRows } from "../../../../testing/run-rows";
import { localSpaceId } from "../../../../testing/test-support";
import { drizzleRunHistoryStore } from "../../../cleanup/adapters/out/drizzle-run-history-store";
import type { RunViews } from "../../application/ports";
import { drizzleRunViews } from "./drizzle-run-views";
import { keptPaths, type LoadPaths } from "./kept-paths";
import { loadRunPaths } from "./run-paths";

const FLOW = JSON.stringify(
	flowOf(
		[
			agent("write", "Write."),
			agent("check", "Check."),
			{
				id: "done",
				type: "end",
				position: { x: 0, y: 0 },
				status: "done",
			},
		],
		[
			edge("write-pass-check", "write", "pass", "check"),
			edge("check-pass-done", "check", "pass", "done"),
		],
	),
);

let db: Database;
let deviceId: string;
let spaceId: string;
let log: RunLog;
let kept: RunViews;

function viewsOf(): RunViews {
	return drizzleRunViews({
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
}

beforeEach(async () => {
	db = await migratedDb();
	deviceId = (await ownDevice(db)).id;
	spaceId = await localSpaceId(db);
	await db.insert(project).values({ id: "p", spaceId, name: "p" });
	log = testRunLog(db, { walkerId: deviceId, dataDir: "/nowhere" });
	kept = viewsOf();
});

async function addRuns(ids: readonly string[]) {
	await insertRunRows(
		db,
		ids.map((id) => ({
			id,
			spaceId,
			projectId: "p",
			flow: FLOW,
			flowRevision: `revision-of-${id}`,
			title: id,
			worktreePath: "/w",
			branch: "b",
			baseRef: "main",
			walkerId: deviceId,
			deviceId,
			deviceNames: JSON.stringify({ [deviceId]: "Mac" }),
		})),
	);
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

function walked(runId: string) {
	const b = runEvents(runId);
	b.runStarted();
	b.stepStarted("s1", "write");
	b.stepEnded("s1", "pass", {}, 0.25);
	b.edge("write-pass-check", "write", "check");
	return b;
}

async function ended(runId: string) {
	const b = walked(runId);
	b.ended("finished");
	await append(runId, b.events);
	return b;
}

async function fromTheRunPage(ids: readonly string[]) {
	const fresh = viewsOf();
	const paths = new Map<string, unknown>();
	for (const id of ids) {
		const [row] = await db
			.select({ id: run.id })
			.from(run)
			.where(eq(run.id, id));
		if (!row) continue;
		const detail = await fresh.getRun(await log.row(id));
		paths.set(id, {
			status: detail.status,
			endedAt: detail.endedAt,
			lastActivityAt: detail.lastActivityAt,
			costUsd: detail.costUsd,
			cleaner: detail.hour?.cleaner ?? null,
			metrics: {
				...(detail.metrics.models ? { models: detail.metrics.models } : {}),
				...(detail.metrics.computer
					? { computer: detail.metrics.computer }
					: {}),
			},
			flowRevision: detail.flowRevision,
			endNodes: detail.flow.nodes
				.filter((node) => node.type === "end")
				.map((node) => node.id),
			traversals: detail.traversals,
			steps: detail.steps.map((step) => ({
				id: step.id,
				nodeId: step.nodeId,
				startedAt: step.startedAt,
				endedAt: step.endedAt,
				outcome: step.outcome,
				costUsd: step.costUsd,
				gate: step.gate ? { openedAt: step.gate.openedAt } : null,
				scope: step.scope ? { parentStepId: step.scope.parentStepId } : null,
			})),
		});
	}
	return paths;
}

async function changeSeqOf(runId: string) {
	const [row] = await db
		.select({ changeSeq: runFacts.changeSeq })
		.from(runFacts)
		.where(eq(runFacts.runId, runId));
	return row?.changeSeq;
}

async function same(ids: readonly string[]) {
	const paths = await kept.runPaths(spaceId, ids);
	expect(paths).toEqual((await fromTheRunPage(ids)) as never);
	expect(await viewsOf().runPaths(spaceId, ids)).toEqual(paths);
	return paths;
}

describe("the paths of runs that a run view keeps", () => {
	test("are what the run page shows, at the first read and at the next", async () => {
		await addRuns(["a", "b"]);
		await ended("a");
		await ended("b");
		const first = await same(["a", "b"]);
		expect(first.get("a")).toMatchObject({
			status: "finished",
			costUsd: 0.25,
			flowRevision: "revision-of-a",
			endNodes: ["done"],
			traversals: { "write-pass-check": 1 },
			steps: [{ id: "s1", nodeId: "write", outcome: "pass", costUsd: 0.25 }],
		});
		expect(await same(["a", "b"])).toEqual(first);
	});

	test("follow a run that was read while it walked, to its end", async () => {
		await addRuns(["a"]);
		const a = walked("a");
		await append("a", a.events);
		expect((await same(["a"])).get("a")?.steps).toHaveLength(1);
		a.stepStarted("s2", "check");
		await append("a", a.events.slice(-1));
		expect((await same(["a"])).get("a")?.steps).toHaveLength(2);
		a.stepEnded("s2", "pass");
		a.ended("finished");
		await append("a", a.events.slice(-2));
		expect((await same(["a"])).get("a")?.steps[1]?.outcome).toBe("pass");
	});

	test("follow an ended run that gets a late event", async () => {
		await addRuns(["a"]);
		await ended("a");
		await same(["a"]);
		const late = runEvents("a");
		late.edge("write-pass-check", "write", "check");
		await append("a", late.events);
		expect((await same(["a"])).get("a")?.traversals).toEqual({
			"write-pass-check": 2,
		});
	});

	test("follow an ended run that a person starts again", async () => {
		await addRuns(["a"]);
		await ended("a");
		await same(["a"]);
		const again = runEvents("a");
		again.resumed("check");
		again.stepStarted("s2", "check");
		await append("a", again.events);
		expect((await same(["a"])).get("a")?.steps).toHaveLength(2);
		const end = runEvents("a");
		end.stepEnded("s2", "fail");
		end.ended("failed", "check failed");
		await append("a", end.events);
		expect((await same(["a"])).get("a")?.steps[1]?.outcome).toBe("fail");
		expect((await same(["a"])).get("a")?.steps[1]?.outcome).toBe("fail");
	});

	test("leave out a run that retention removed", async () => {
		await addRuns(["a", "b"]);
		await ended("a");
		await ended("b");
		await same(["a", "b"]);
		await drizzleRunHistoryStore(db).forget(["a"]);
		expect([...(await same(["a", "b"])).keys()]).toEqual(["b"]);
	});

	test("are right when a read holds more runs than it keeps", async () => {
		const ids = ["r1", "r2", "r3", "r4", "r5"];
		await addRuns(ids);
		for (const id of ids) await ended(id);
		const small = keptPaths(db, loadRunPaths(db, log), 2);
		const fresh = await fromTheRunPage(ids);
		expect(await small(spaceId, ids)).toEqual(fresh as never);
		expect(await small(spaceId, [...ids].reverse())).toEqual(fresh as never);
	});

	test("are read again only for a run that changed, and each time for a run that still walks", async () => {
		await addRuns(["done", "walks"]);
		await ended("done");
		await append("walks", walked("walks").events);
		const real = loadRunPaths(db, log);
		const asked: string[][] = [];
		const load: LoadPaths = (runIds) => {
			asked.push([...runIds]);
			return real(runIds);
		};
		const paths = keptPaths(db, load);
		await paths(spaceId, ["done", "walks"]);
		await paths(spaceId, ["done", "walks"]);
		const late = runEvents("done");
		late.edge("write-pass-check", "write", "check");
		await append("done", late.events);
		await paths(spaceId, ["done", "walks"]);
		expect(asked).toEqual([["done", "walks"], ["walks"], ["done", "walks"]]);
	});

	test("are not given to a read of another Space, also after their own Space read them", async () => {
		await addRuns(["a"]);
		await ended("a");
		expect([...(await kept.runPaths("another-space", ["a"])).keys()]).toEqual(
			[],
		);
		await same(["a"]);
		expect([...(await kept.runPaths("another-space", ["a"])).keys()]).toEqual(
			[],
		);
		expect([...(await same(["a"])).keys()]).toEqual(["a"]);
	});

	test("follow a run that retention removed and that arrives again with the same change number", async () => {
		await addRuns(["b", "a"]);
		await ended("b");
		await ended("a");
		const before = await changeSeqOf("a");
		expect((await same(["a"])).get("a")?.steps[0]?.outcome).toBe("pass");

		await drizzleRunHistoryStore(db).forget(["a"]);
		log.forget(["a"]);
		await addRuns(["a"]);
		const again = runEvents("a");
		again.runStarted();
		again.stepStarted("s1", "write");
		again.stepEnded("s1", "fail");
		again.stepStarted("s2", "check");
		again.ended("failed", "write failed");
		await append("a", again.events);

		expect(await changeSeqOf("a")).toBe(before);
		expect((await same(["a"])).get("a")?.steps.map((s) => s.outcome)).toEqual([
			"fail",
			null,
		]);
	});
});
