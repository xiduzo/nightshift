import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { event, project, walkerTop } from "@nightshift/db/schema";
import { eq } from "drizzle-orm";
import { testRunLog } from "../../testing/run-log";
import { insertRunRows } from "../../testing/run-rows";
import { createSandbox, type Sandbox } from "../../testing/test-support";
import type { EventInput } from "../events/events";
import { sessionCost } from "../state/cost";
import type { LiveSpend } from "../state/live-spend";
import type { RunState } from "../state/run-state";

let sandbox: Sandbox;
beforeEach(async () => {
	sandbox = await createSandbox();
	await sandbox.db
		.insert(project)
		.values({ id: "p", spaceId: sandbox.spaceId, name: "p" });
	await insertRunRows(sandbox.db, [
		{
			id: "r1",
			spaceId: sandbox.spaceId,
			projectId: "p",
			flow: "{}",
			title: "r1",
			worktreePath: "/w",
			branch: "b",
			baseRef: "main",
			walkerId: sandbox.deviceId,
			deviceId: sandbox.deviceId,
			deviceNames: JSON.stringify({ [sandbox.deviceId]: "Mac" }),
		},
	]);
});
afterEach(async () => {
	await sandbox.cleanup();
});

const opened: EventInput<"RunStarted" | "StepStarted" | "SessionStarted">[] = [
	{
		type: "RunStarted",
		runId: "r1",
		payload: {
			projectId: "p",
			flowName: "f",
			title: "t",
			start: "a",
			inputs: {},
		},
	},
	{
		type: "StepStarted",
		runId: "r1",
		stepId: "s1",
		payload: {
			nodeId: "a",
			nodeType: "agent",
			visit: 1,
			transcriptPath: "/t/s1.ndjson",
			logPath: null,
			scope: null,
			deviceId: "d-here",
		},
	},
	{
		type: "SessionStarted",
		runId: "r1",
		stepId: "s1",
		sessionId: "x1",
		payload: { prompt: "Go", resumeSessionId: null, harness: "claude-code" },
	},
];

const sumCost = (run: RunState) =>
	[...run.sessions.values()].reduce((usd, s) => usd + sessionCost(s).usd, 0);

const spend = (costUsd: number, at: number): LiveSpend => ({
	spaceId: sandbox.spaceId,
	runId: "r1",
	stepId: "s1",
	sessionId: "x1",
	walkerId: sandbox.deviceId,
	spent: { usage: { inputTokens: 10, outputTokens: 1 }, costUsd },
	at,
});

async function openRun() {
	const log = testRunLog(sandbox.db, {
		walkerId: sandbox.deviceId,
		dataDir: sandbox.dataDir,
	});
	for (const input of opened) await log.append(input as EventInput<never>);
	return log;
}

describe("the spend so far of a running session", () => {
	test("shows in each read of the run, and writes no event", async () => {
		const log = await openRun();
		const before = (await log.events("r1")).length;
		expect(await log.spend(spend(0.4, 10))).toBe(true);
		expect(sumCost(await log.state("r1"))).toBe(0.4);
		expect((await log.derive(["r1"], sumCost)).get("r1")).toBe(0.4);
		expect(await log.spend(spend(0.7, 20))).toBe(true);
		expect((await log.derive(["r1"], sumCost)).get("r1")).toBe(0.7);
		expect((await log.events("r1")).length).toBe(before);
	});

	test("an older spend does not replace a newer one", async () => {
		const log = await openRun();
		await log.spend(spend(0.7, 20));
		expect(await log.spend(spend(0.4, 10))).toBe(false);
		expect(sumCost(await log.state("r1"))).toBe(0.7);
	});

	test("goes when its session ends, and a later spend of the ended session is refused", async () => {
		const log = await openRun();
		await log.spend(spend(0.4, 10));
		await log.append({
			type: "SessionEnded",
			runId: "r1",
			stepId: "s1",
			sessionId: "x1",
			payload: {
				outcome: "finished",
				error: null,
				errorKind: null,
				usage: { inputTokens: 12, outputTokens: 2 },
				costUsd: 0.5,
				resetAt: null,
			},
		});
		expect(log.spends()).toEqual([]);
		expect(sumCost(await log.state("r1"))).toBe(0.5);
		expect(await log.spend(spend(0.9, 30))).toBe(false);
		expect(log.spends()).toEqual([]);
	});

	test("goes when the run ends", async () => {
		const log = await openRun();
		await log.spend(spend(0.4, 10));
		await log.append({
			type: "RunEnded",
			runId: "r1",
			payload: { status: "failed", reason: null, endReason: "_OTHER" },
		});
		expect(log.spends()).toEqual([]);
	});

	test("a Walker numbers its next event after the top it kept of the spend events that went", async () => {
		const log = await openRun();
		const last = (await log.events("r1")).length;
		await sandbox.db
			.insert(walkerTop)
			.values({ walkerId: sandbox.deviceId, walkerSeq: last + 40 });
		await log.append({
			type: "EdgeTaken",
			runId: "r1",
			payload: { edgeId: "e", from: "a", to: "b", outcome: "pass" },
		});
		const [row] = await sandbox.db
			.select({ walkerSeq: event.walkerSeq })
			.from(event)
			.where(eq(event.type, "EdgeTaken"));
		expect(row?.walkerSeq).toBe(last + 41);
	});
});
