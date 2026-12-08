import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { fakeHarness, reportingScript } from "@nightshift/agents/testing";
import {
	agentSession,
	event,
	member,
	organization,
	project,
	run as runTable,
	user,
} from "@nightshift/db/schema";
import type { WalkRef } from "@nightshift/engine";
import {
	createSpaceDocuments,
	NIGHT_SHIFT,
	type SpaceDocuments,
} from "@nightshift/engine";
import type { RunStatus } from "@nightshift/engine/run-status";
import {
	createSandbox,
	expectRunLogsInSync,
	joinSpace,
	type Sandbox,
	testRunLog,
	waitFor,
} from "@nightshift/engine/testing";
import type { Flow } from "@nightshift/flows";
import { FLOW_VERSION } from "@nightshift/flows";
import { now } from "@nightshift/time";
import { and, eq, max, sql } from "drizzle-orm";
import type { HostRelay as Relay, RunCommand } from "../contract";
import { createTestPeerEngine, withPeers } from "../testing";
import { deviceDirectory } from "../wire-peers-directory";
import type { PeerEngine } from "../wire-peers-engine";
import {
	ForeignRowsError,
	forgetSent,
	MissingFlowCopyError,
	MissingProjectError,
	markSent,
	mergeCursors,
	NO_ROWS,
	sentRows,
} from "./rows";

let a: Sandbox;
let b: Sandbox;
beforeEach(async () => {
	[a, b] = await Promise.all([createSandbox(), createSandbox()]);
});
afterEach(async () => {
	await Promise.all([a.cleanup(), b.cleanup()]);
});

const HOST = "the-host";

const gateFlow: Flow = {
	version: FLOW_VERSION,
	inputs: [],
	outputs: [],
	start: "hello",
	nodes: [
		{
			id: "hello",
			type: "command",
			position: { x: 0, y: 0 },
			command: "echo hello",
			stdout: "text",
		},
		{
			id: "ship",
			type: "decision",
			position: { x: 0, y: 0 },
			prompt: "Ship it?",
			options: [{ name: "approve" }, { name: "reject" }],
			by: "person",
			decider: "typesafe",
		},
	],
	edges: [{ id: "e1", from: "hello", outcome: "pass", to: "ship" }],
} as Flow;

const runLogs = new Map<Sandbox, ReturnType<typeof testRunLog>>();

function engineOf(
	sandbox: Sandbox,
	options: {
		relay?: Relay;
		harness?: ReturnType<typeof fakeHarness>;
		documents?: SpaceDocuments;
	} = {},
): PeerEngine {
	return createTestPeerEngine(
		withPeers({
			db: sandbox.db,
			harnesses: options.harness ? { "claude-code": options.harness } : {},
			deviceId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
			scheduler: false,
			...(options.relay ? { relay: options.relay } : {}),
			...(options.documents ? { spaceDocuments: options.documents } : {}),
		}),
		{ runLog: runLogFor(sandbox) },
	);
}

function runLogFor(sandbox: Sandbox) {
	const runLog = testRunLog(sandbox.db, {
		walkerId: sandbox.deviceId,
		dataDir: sandbox.dataDir,
	});
	runLogs.set(sandbox, runLog);
	return runLog;
}

async function statusOf(engine: PeerEngine, spaceId: string, runId: string) {
	return (await engine.space(spaceId, NIGHT_SHIFT).getRun(runId)).status;
}

async function untilStatus(
	engine: PeerEngine,
	spaceId: string,
	runId: string,
	status: RunStatus,
) {
	await waitFor(
		async () => (await statusOf(engine, spaceId, runId)) === status,
		{
			label: `status ${status}`,
		},
	);
}

async function projectOnB(projectId: string) {
	const [row] = await a.db
		.select()
		.from(project)
		.where(eq(project.id, projectId));
	if (!row) throw new Error("no project");
	await b.db.insert(project).values(row);
}

async function copyRows(engineA: PeerEngine, engineB: PeerEngine) {
	const cursors = await engineB.exchange.cursorsWith(HOST);
	const { rows, cursors: moved } = await engineA.exchange.rowsAfter({
		spaces: [a.spaceId],
		cursors,
		except: b.deviceId,
	});
	const added = await engineB.exchange.ingest(rows);
	await engineB.exchange.advance(HOST, moved);
	return added;
}

describe("the run history exchange", () => {
	test("B gets A's run by cursor, once, and derives the same status", async () => {
		const engineA = engineOf(a);
		const engineB = engineOf(b);
		const { id: projectId } = await engineA
			.space(a.spaceId, NIGHT_SHIFT)
			.addProject({ repoPath: a.repoPath });
		await projectOnB(projectId);
		const run = await engineA
			.space(a.spaceId, NIGHT_SHIFT)
			.startRun({ projectId, flow: gateFlow });
		await untilStatus(engineA, a.spaceId, run.id, "waiting");

		const first = await copyRows(engineA, engineB);
		expect(first.length).toBeGreaterThan(0);
		expect(first.every((e) => e.runId === run.id)).toBe(true);
		expect(await statusOf(engineB, a.spaceId, run.id)).toBe("waiting");
		const onB = await engineB.space(a.spaceId, NIGHT_SHIFT).getRun(run.id);
		expect(onB.walker).toMatchObject({ id: a.deviceId, thisDevice: false });
		expect(onB.takeOverCommand).toBeNull();
		expect(
			(await engineB.space(a.spaceId, NIGHT_SHIFT).listGates())[0],
		).toMatchObject({
			runId: run.id,
			walker: { id: a.deviceId, thisDevice: false },
			answerPending: false,
		});

		expect(await copyRows(engineA, engineB)).toEqual([]);
		const again = await engineA.exchange.rowsAfter({
			spaces: [a.spaceId],
			cursors: {},
			except: b.deviceId,
		});
		expect(await engineB.exchange.ingest(again.rows)).toEqual([]);

		const gate = (await engineA.space(a.spaceId, NIGHT_SHIFT).listGates())[0];
		await engineA.space(a.spaceId, NIGHT_SHIFT).act(run.id, {
			kind: "answer",
			stepId: gate?.stepId as string,
			choice: "approve",
		});
		await untilStatus(engineA, a.spaceId, run.id, "finished");
		const rest = await copyRows(engineA, engineB);
		expect(rest[0]?.seq).toBeGreaterThan(first.at(-1)?.seq ?? 0);
		expect(await statusOf(engineB, a.spaceId, run.id)).toBe("finished");
		expect(await engineB.space(a.spaceId, NIGHT_SHIFT).listGates()).toEqual([]);

		const own = await a.db
			.select()
			.from(event)
			.where(eq(event.runId, run.id))
			.orderBy(event.walkerSeq);
		const copied = await b.db
			.select()
			.from(event)
			.where(eq(event.runId, run.id))
			.orderBy(event.seq);
		expect(copied.map((e) => [e.walkerId, e.walkerSeq, e.type, e.at])).toEqual(
			own.map((e) => [e.walkerId, e.walkerSeq, e.type, e.at]),
		);
	});

	test("a flow copy goes once on a stream, and a receiver that lacks it gets it again", async () => {
		const engineA = engineOf(a);
		const engineB = engineOf(b);
		const { id: projectId } = await engineA
			.space(a.spaceId, NIGHT_SHIFT)
			.addProject({ repoPath: a.repoPath });
		await projectOnB(projectId);
		const start = async () => {
			const run = await engineA
				.space(a.spaceId, NIGHT_SHIFT)
				.startRun({ projectId, flow: gateFlow });
			await untilStatus(engineA, a.spaceId, run.id, "waiting");
			return run.id;
		};
		const sent = sentRows();
		const read = (cursors: Record<string, Record<string, number>>) =>
			engineA.exchange.rowsAfter({
				spaces: [a.spaceId],
				cursors,
				except: b.deviceId,
				sent,
			});
		const first = await start();
		const one = await read({});
		markSent(sent, one.rows);
		const second = await start();
		const two = await read(one.cursors);
		const [row] = one.rows.runs;
		if (!row) throw new Error("no run row");
		expect(one.rows.flows.map((f) => f.hash).sort()).toEqual(
			[row.flowHash, row.bodyFlowsHash].sort(),
		);
		expect(two.rows.runs.map((r) => r.id)).toEqual([second]);
		expect(two.rows.flows).toEqual([]);
		expect(two.rows.runs[0]?.flowHash).toBe(one.rows.runs[0]?.flowHash);

		await expect(engineB.exchange.ingest(two.rows)).rejects.toBeInstanceOf(
			MissingFlowCopyError,
		);
		forgetSent(sent);
		const again = await read({});
		await engineB.exchange.ingest(again.rows);
		expect(await statusOf(engineB, a.spaceId, first)).toBe("waiting");
		expect(await statusOf(engineB, a.spaceId, second)).toBe("waiting");
		await expect(
			engineB.exchange.ingest({
				...NO_ROWS,
				flows: [{ hash: "0".repeat(64), json: "{}" }],
			}),
		).resolves.toEqual([]);
	});

	test("the spend so far of a running session travels without an event, once per change", async () => {
		const engineA = engineOf(a);
		const engineB = engineOf(b);
		const { id: projectId } = await engineA
			.space(a.spaceId, NIGHT_SHIFT)
			.addProject({ repoPath: a.repoPath });
		await projectOnB(projectId);
		const run = await engineA
			.space(a.spaceId, NIGHT_SHIFT)
			.startRun({ projectId, flow: gateFlow });
		await untilStatus(engineA, a.spaceId, run.id, "waiting");
		await copyRows(engineA, engineB);
		const spend = (at: number) => ({
			spaceId: a.spaceId,
			runId: run.id,
			stepId: "step",
			sessionId: "session",
			walkerId: a.deviceId,
			spent: { usage: { inputTokens: 10, outputTokens: 1 }, costUsd: at / 100 },
			at,
		});
		const events = await a.db.select().from(event);
		await runLogs.get(a)?.spend(spend(1));
		expect(await a.db.select().from(event)).toEqual(events);

		const sent = sentRows();
		const read = () =>
			engineA.exchange.rowsAfter({
				spaces: [a.spaceId],
				cursors: {},
				except: b.deviceId,
				sent,
			});
		const told = await read();
		expect(told.rows.spends).toEqual([spend(1)]);
		markSent(sent, told.rows);
		expect((await read()).rows.spends).toEqual([]);
		await runLogs.get(a)?.spend(spend(2));
		expect((await read()).rows.spends).toEqual([spend(2)]);

		await engineB.exchange.ingest({ ...NO_ROWS, spends: [spend(2)] });
		const onB = await engineB.exchange.rowsAfter({
			spaces: [a.spaceId],
			cursors: {},
			except: "a-third-device",
		});
		expect(onB.rows.spends).toEqual([spend(2)]);
		await expect(
			engineB.exchange.ingest(
				{ ...NO_ROWS, spends: [spend(3)] },
				{
					walker: b.deviceId,
				},
			),
		).rejects.toBeInstanceOf(ForeignRowsError);
		const stale = {
			...spend(4),
			walkerId: "the-walker-before",
			spaceId: "space-before",
		};
		await expect(
			engineB.exchange.ingest({ ...NO_ROWS, spends: [stale] }),
		).resolves.toEqual([]);
		await expect(
			engineB.exchange.ingest(
				{ ...NO_ROWS, spends: [{ ...spend(5), spaceId: "space-before" }] },
				{ walker: a.deviceId, spaces: [a.spaceId] },
			),
		).resolves.toEqual([]);
		const later = await engineB.exchange.rowsAfter({
			spaces: [a.spaceId, "space-before"],
			cursors: {},
			except: "a-third-device",
		});
		expect(later.rows.spends).toEqual([spend(2)]);
	});

	test("a session's harness id comes from its HarnessSessionAssigned event", async () => {
		const harness = fakeHarness(() => reportingScript("pass", "Done."));
		const engineA = engineOf(a, { harness });
		const engineB = engineOf(b);
		const { id: projectId } = await engineA
			.space(a.spaceId, NIGHT_SHIFT)
			.addProject({ repoPath: a.repoPath });
		await projectOnB(projectId);
		const run = await engineA.space(a.spaceId, NIGHT_SHIFT).startRun({
			projectId,
			flow: {
				version: FLOW_VERSION,
				inputs: [],
				outputs: [],
				start: "agent",
				nodes: [
					{
						id: "agent",
						type: "agent",
						position: { x: 0, y: 0 },
						prompt: "Go",
						harness: "claude-code",
						model: "sonnet",
						permissionMode: "acceptEdits",
						session: "fresh",
					},
				],
				edges: [],
			} as Flow,
		});
		await untilStatus(engineA, a.spaceId, run.id, "finished");
		await copyRows(engineA, engineB);
		const [onA] = await a.db
			.select()
			.from(agentSession)
			.where(eq(agentSession.runId, run.id));
		const [onB] = await b.db
			.select()
			.from(agentSession)
			.where(eq(agentSession.runId, run.id));
		expect(onA?.harnessSessionId).toBeTruthy();
		expect(onB?.harnessSessionId).toBe(onA?.harnessSessionId as string);
	});

	test("a batch with another Walker's row, or another Space's, is refused whole; a missing project is not yet", async () => {
		const engineA = engineOf(a);
		const engineB = engineOf(b);
		const { id: projectId } = await engineA
			.space(a.spaceId, NIGHT_SHIFT)
			.addProject({ repoPath: a.repoPath });
		const run = await engineA
			.space(a.spaceId, NIGHT_SHIFT)
			.startRun({ projectId, flow: gateFlow });
		await untilStatus(engineA, a.spaceId, run.id, "waiting");
		const { rows } = await engineA.exchange.rowsAfter({
			spaces: [a.spaceId],
			cursors: {},
		});

		expect(engineB.exchange.ingest(rows)).rejects.toBeInstanceOf(
			MissingProjectError,
		);
		await projectOnB(projectId);

		expect(
			engineB.exchange.ingest(rows, { walker: "someone-else" }),
		).rejects.toBeInstanceOf(ForeignRowsError);
		expect(
			engineB.exchange.ingest(rows, {
				walker: a.deviceId,
				spaces: ["another-space"],
			}),
		).rejects.toBeInstanceOf(ForeignRowsError);
		const forged = {
			...NO_ROWS,
			events: [{ ...rows.events[0], walkerId: "someone-else" }],
		} as typeof rows;
		await engineB.exchange.ingest(rows, {
			walker: a.deviceId,
			spaces: [a.spaceId],
		});
		expect(
			engineB.exchange.ingest(forged, { walker: "someone-else" }),
		).rejects.toBeInstanceOf(ForeignRowsError);
		expect(await statusOf(engineB, a.spaceId, run.id)).toBe("waiting");
	});

	test("cursors move forward per Host, Space and Walker, never back", async () => {
		const engineB = engineOf(b);
		const { exchange } = engineB;
		await exchange.advance(HOST, { s1: { w1: 5, w2: 3 } });
		await exchange.advance(HOST, { s1: { w1: 2 }, s2: { w1: 7 } });
		await exchange.advance("another-host", { s1: { w1: 9 } });
		expect(await exchange.cursorsWith(HOST)).toEqual({
			s1: { w1: 5, w2: 3 },
			s2: { w1: 7 },
		});
	});
});

describe("a batch and what follows from it", () => {
	async function waitingOnA(engineA: PeerEngine) {
		const { id: projectId } = await engineA
			.space(a.spaceId, NIGHT_SHIFT)
			.addProject({ repoPath: a.repoPath });
		await projectOnB(projectId);
		const run = await engineA
			.space(a.spaceId, NIGHT_SHIFT)
			.startRun({ projectId, flow: gateFlow });
		await untilStatus(engineA, a.spaceId, run.id, "waiting");
		return { projectId, runId: run.id };
	}

	async function logOn(
		sandbox: Sandbox,
		runId: string,
		walkerId: string,
		type: string,
		payload: object,
	) {
		const [counted] = await sandbox.db
			.select({ latest: max(event.walkerSeq) })
			.from(event)
			.where(eq(event.walkerId, walkerId));
		await (runLogs.get(sandbox) ?? runLogFor(sandbox)).ingest([
			{
				spaceId: a.spaceId,
				runId,
				stepId: null,
				sessionId: null,
				type,
				payload: JSON.stringify(payload),
				at: now(),
				walkerId,
				walkerSeq: (counted?.latest ?? 0) + 1,
			},
		]);
	}

	async function typesOn(sandbox: Sandbox, runId: string) {
		return (
			await sandbox.db
				.select()
				.from(event)
				.where(eq(event.runId, runId))
				.orderBy(event.seq)
		).map((e) => `${e.walkerId === a.deviceId ? "A" : e.walkerId}:${e.type}`);
	}

	function relayOf(archive: (ref: WalkRef) => Promise<string | null>): Relay {
		return {
			command: async () => {},
			addProject: async () => ({ projectId: "p" }),
			addWithoutFolder: async () => ({ projectId: "p" }),
			addClone: async () => {},
			reachable: async () => false,
			archiveGet: async (ref) => (ref.kind === "content" ? null : archive(ref)),
			archivePut: async () => true,
			inStep: async () => "in step" as const,
			startRun: async () => {
				throw new Error("not in this test");
			},
			offer: async () => {},
			withdrawOffer: async () => {},
			devices: async () => [],
			heldStarts: async () => [],
			startHeldNow: async () => ({ runId: "r" }),
			cancelHeld: async () => {},
		};
	}

	async function moveToB(engineA: PeerEngine, runId: string) {
		const files = new Map<string, string>();
		const own = async (ref: WalkRef) => {
			const content = await engineA.exchange.archive.own(ref);
			if (content !== null) files.set(fileKey(ref), content);
		};
		await own({ kind: "checkpoint", spaceId: a.spaceId, runId });
		for (const { id } of (
			await engineA.space(a.spaceId, NIGHT_SHIFT).getRun(runId)
		).steps) {
			await own({ kind: "transcript", spaceId: a.spaceId, runId, stepId: id });
		}
		await logOn(a, runId, a.deviceId, "WalkerMoved", {
			from: a.deviceId,
			to: b.deviceId,
			by: null,
		});
		return files;
	}

	const fileKey = (ref: WalkRef) =>
		ref.kind === "checkpoint" ? ref.kind : `${ref.kind}:${ref.stepId}`;

	test("lands whole or not at all: a crash before the run's Walker moved repeats the move when the batch comes again", async () => {
		const engineA = engineOf(a);
		const engineB = engineOf(b);
		const { runId } = await waitingOnA(engineA);
		await logOn(a, runId, a.deviceId, "WalkerMoved", {
			from: a.deviceId,
			to: "device-c",
			by: null,
		});
		await b.db.run(
			sql.raw(
				"create trigger stop_here before update of walker_id on run begin select raise(abort, 'The computer stopped.'); end",
			),
		);
		await expect(copyRows(engineA, engineB)).rejects.toThrow();
		expect(await typesOn(b, runId)).toEqual([]);
		await expect(
			engineB.space(a.spaceId, NIGHT_SHIFT).getRun(runId),
		).rejects.toThrow();
		expect(await engineB.exchange.cursorsWith(HOST)).toEqual({});

		await b.db.run(sql.raw("drop trigger stop_here"));
		await copyRows(engineA, engineB);
		expect(await typesOn(b, runId)).toEqual(await typesOn(a, runId));
		expect(
			(await engineB.space(a.spaceId, NIGHT_SHIFT).getRun(runId)).walker.id,
		).toBe("device-c");

		await b.db
			.update(runTable)
			.set({ walkerId: a.deviceId })
			.where(eq(runTable.id, runId));
		const again = await engineA.exchange.rowsAfter({
			spaces: [a.spaceId],
			cursors: {},
		});
		expect(await engineB.exchange.ingest(again.rows)).toEqual([]);
		expect(
			(await engineB.space(a.spaceId, NIGHT_SHIFT).getRun(runId)).walker.id,
		).toBe("device-c");
	});

	test("comes in the order its events landed on the Host: a third Replica stores a moved run as it happened", async () => {
		const c = await createSandbox();
		try {
			const engineA = engineOf(a);
			const host = engineOf(b);
			const third = engineOf(c);
			const { projectId, runId } = await waitingOnA(engineA);
			const [row] = await a.db
				.select()
				.from(project)
				.where(eq(project.id, projectId));
			await c.db.insert(project).values(row as typeof project.$inferInsert);
			await copyRows(engineA, host);
			const next = "-next-walker";
			await logOn(b, runId, a.deviceId, "WalkerMoved", {
				from: a.deviceId,
				to: next,
				by: null,
			});
			await logOn(b, runId, next, "WalkerArrived", { from: a.deviceId });
			await logOn(b, runId, next, "StopRequested", {});

			const { rows } = await host.exchange.rowsAfter({
				spaces: [a.spaceId],
				cursors: {},
				limit: 3,
			});
			expect(rows.events.every((e) => e.walkerId === a.deviceId)).toBe(true);
			let cursors = {};
			while (true) {
				const batch = await host.exchange.rowsAfter({
					spaces: [a.spaceId],
					cursors,
					limit: 3,
				});
				if (batch.rows.events.length === 0) break;
				await third.exchange.ingest(batch.rows);
				cursors = mergeCursors(cursors, batch.cursors);
			}
			expect(await typesOn(c, runId)).toEqual(await typesOn(b, runId));
			expect((await typesOn(c, runId)).slice(-3)).toEqual([
				"A:WalkerMoved",
				`${next}:WalkerArrived`,
				`${next}:StopRequested`,
			]);
		} finally {
			await c.cleanup();
		}
	});

	test("a run moved here is taken over again until it arrives", async () => {
		let archive = new Map<string, string>();
		const engineA = engineOf(a);
		const engineB = engineOf(b, {
			relay: relayOf(async (ref) => archive.get(fileKey(ref)) ?? null),
		});
		const { runId } = await waitingOnA(engineA);
		const files = await moveToB(engineA, runId);
		await copyRows(engineA, engineB);
		expect(
			(await engineB.space(a.spaceId, NIGHT_SHIFT).getRun(runId)).walker.id,
		).toBe(b.deviceId);
		await Bun.sleep(200);
		expect(await typesOn(b, runId)).not.toContain(
			`${b.deviceId}:WalkerArrived`,
		);

		archive = files;
		await waitFor(
			async () =>
				(await typesOn(b, runId)).at(-1) === `${b.deviceId}:WalkerArrived`,
			{ label: "the run to arrive", timeoutMs: 15_000 },
		);
		expect(await statusOf(engineB, a.spaceId, runId)).toBe("waiting");
	});

	test("a Command that comes before its run arrived is applied once it arrived: never lost, never twice", async () => {
		let archive = new Map<string, string>();
		const documents = createSpaceDocuments({
			db: b.db,
			directory: deviceDirectory(b.db),
		});
		try {
			const space = await documents.open(a.spaceId);
			space.doc.transact(() => {
				space.members.set("person-ada", { name: "Ada", role: "member" });
			});
			const engineA = engineOf(a);
			const engineB = engineOf(b, {
				relay: relayOf(async (ref) => archive.get(fileKey(ref)) ?? null),
				documents,
			});
			const { runId } = await waitingOnA(engineA);
			const files = await moveToB(engineA, runId);
			const gate = (
				await engineA.space(a.spaceId, NIGHT_SHIFT).getRun(runId)
			).steps.at(-1);
			const command: RunCommand = {
				id: "command-1",
				spaceId: a.spaceId,
				runId,
				walkerId: b.deviceId,
				personId: "person-ada",
				createdAt: now(),
				kind: "gate.resolve",
				payload: { stepId: gate?.id as string, choice: "approve" },
			};

			const asked = now();
			await expect(engineB.exchange.apply(command, engineB)).rejects.toThrow(
				"The run is still on its way to this device.",
			);
			expect(now() - asked).toBeLessThan(5_000);

			await copyRows(engineA, engineB);
			const before = await typesOn(b, runId);
			await expect(engineB.exchange.apply(command, engineB)).rejects.toThrow(
				"The run is still on its way to this device.",
			);
			expect(await typesOn(b, runId)).toEqual(before);

			archive = files;
			expect(await engineB.exchange.apply(command, engineB)).toBeNull();
			expect(await engineB.exchange.apply(command, engineB)).toBeNull();
			await untilStatus(engineB, a.spaceId, runId, "finished");
			const types = (await typesOn(b, runId)).slice(before.length);
			expect(types[0]).toBe(`${b.deviceId}:WalkerArrived`);
			const answers = (
				await b.db.select().from(event).where(eq(event.runId, runId))
			).filter(
				(e) =>
					e.type === "StepEnded" && JSON.parse(e.payload).outcome === "approve",
			);
			expect(answers).toHaveLength(1);
			expect(JSON.parse(answers[0]?.payload as string).commandId).toBe(
				"command-1",
			);
			await engineB.dispose();
			await engineA.dispose();
		} finally {
			await documents.flush();
		}
	});

	test("a Command for a run that moved on from here, or that ended elsewhere, is done with why", async () => {
		const engineA = engineOf(a);
		const engineB = engineOf(b);
		const { projectId, runId } = await waitingOnA(engineA);
		const command = (walkerId: string): RunCommand => ({
			id: `command-${walkerId}`,
			spaceId: a.spaceId,
			runId,
			walkerId,
			personId: "person-a",
			createdAt: now(),
			kind: "signal.send",
			payload: { name: "go" },
		});

		const ended = await engineA
			.space(a.spaceId, NIGHT_SHIFT)
			.startRun({ projectId, flow: gateFlow });
		await untilStatus(engineA, a.spaceId, ended.id, "waiting");
		const gate = (await engineA.space(a.spaceId, NIGHT_SHIFT).listGates()).find(
			(g) => g.runId === ended.id,
		);
		await engineA.space(a.spaceId, NIGHT_SHIFT).act(ended.id, {
			kind: "answer",
			stepId: gate?.stepId as string,
			choice: "approve",
		});
		await untilStatus(engineA, a.spaceId, ended.id, "finished");
		await copyRows(engineA, engineB);
		expect(
			await engineB.exchange.apply(
				{ ...command(b.deviceId), runId: ended.id },
				engineB,
			),
		).toBe("The run ended before this reached it.");

		await moveToB(engineA, runId);
		await a.db
			.update(runTable)
			.set({ walkerId: b.deviceId })
			.where(eq(runTable.id, runId));
		await engineA.dispose();
		const restarted = engineOf(a);
		expect(await restarted.exchange.apply(command(a.deviceId), restarted)).toBe(
			"The run moved to another device before this reached it.",
		);
		await engineB.dispose();
		await restarted.dispose();
	});

	test("a run moved here that a restart cut short is taken over when the next engine is ready", async () => {
		let archive = new Map<string, string>();
		const relay = relayOf(async (ref) => archive.get(fileKey(ref)) ?? null);
		const engineA = engineOf(a);
		const before = engineOf(b, { relay });
		const { runId } = await waitingOnA(engineA);
		const files = await moveToB(engineA, runId);
		await copyRows(engineA, before);
		await Bun.sleep(200);
		await before.dispose();
		expect(await typesOn(b, runId)).not.toContain(
			`${b.deviceId}:WalkerArrived`,
		);

		archive = files;
		const after = engineOf(b, { relay });
		await waitFor(
			async () =>
				(await typesOn(b, runId)).at(-1) === `${b.deviceId}:WalkerArrived`,
			{ label: "the run to arrive", timeoutMs: 15_000 },
		);
		expect(await statusOf(after, a.spaceId, runId)).toBe("waiting");
	});
});

describe("a run walked elsewhere", () => {
	async function waitingOnB(relay?: Relay) {
		const engineA = engineOf(a);
		const engineB = engineOf(b, relay ? { relay } : {});
		const { id: projectId } = await engineA
			.space(a.spaceId, NIGHT_SHIFT)
			.addProject({ repoPath: a.repoPath });
		await projectOnB(projectId);
		const run = await engineA
			.space(a.spaceId, NIGHT_SHIFT)
			.startRun({ projectId, flow: gateFlow });
		await untilStatus(engineA, a.spaceId, run.id, "waiting");
		await copyRows(engineA, engineB);
		const gate = (await engineB.space(a.spaceId, NIGHT_SHIFT).listGates())[0];
		return { engineA, engineB, run, stepId: gate?.stepId as string };
	}

	test("answering its Gate, signalling and stopping travel to its Walker as commands", async () => {
		const sent: Parameters<Relay["command"]>[0][] = [];
		const relay: Relay = {
			command: async (command) => {
				sent.push(command);
			},
			addProject: async () => ({ projectId: "p" }),
			addWithoutFolder: async () => ({ projectId: "p" }),
			addClone: async () => {},
			reachable: async () => false,
			archiveGet: async () => null,
			archivePut: async () => true,
			inStep: async () => "in step" as const,
			startRun: async () => {
				throw new Error("not in this test");
			},
			offer: async () => {},
			withdrawOffer: async () => {},
			devices: async () => [],
			heldStarts: async () => [],
			startHeldNow: async () => ({ runId: "r" }),
			cancelHeld: async () => {},
		};
		const { engineB, run, stepId } = await waitingOnB(relay);
		await joinSpace(b.db, a.spaceId, "person-a");
		const space = engineB.space(a.spaceId, {
			personId: "person-a",
			door: "session",
		});

		await space.act(run.id, { kind: "answer", stepId, choice: "approve" });
		await space.act(run.id, { kind: "stop", when: "after-step" });
		expect(sent).toEqual([
			{
				kind: "gate.resolve",
				payload: { stepId, choice: "approve" },
				spaceId: a.spaceId,
				runId: run.id,
				walkerId: a.deviceId,
				personId: "person-a",
			},
			{
				kind: "run.stop",
				payload: { when: "after-step" },
				spaceId: a.spaceId,
				runId: run.id,
				walkerId: a.deviceId,
				personId: "person-a",
			},
		]);
		expect(await statusOf(engineB, a.spaceId, run.id)).toBe("waiting");
		expect(
			space.act(run.id, { kind: "answer", stepId, choice: "maybe" }),
		).rejects.toThrow();
		expect(space.act(run.id, { kind: "signal", name: "go" })).rejects.toThrow(
			"does not wait for that signal",
		);
	});

	test("it is never resumed or recovered here, and without a relay it is read-only", async () => {
		const { engineB, run, stepId } = await waitingOnB();
		await joinSpace(b.db, a.spaceId, "p");
		expect(
			engineB
				.space(a.spaceId, NIGHT_SHIFT)
				.act(run.id, { kind: "rerun", nodeId: "ship" }),
		).rejects.toThrow("Another device");
		expect(
			engineB
				.space(a.spaceId, { personId: "p", door: "session" })
				.act(run.id, { kind: "answer", stepId, choice: "approve" }),
		).rejects.toThrow("cannot reach");

		const before = await b.db
			.select()
			.from(event)
			.where(eq(event.runId, run.id));
		const restarted = engineOf(b);
		await restarted.space(b.spaceId, NIGHT_SHIFT).listProjects();
		await Bun.sleep(50);
		const after = await b.db
			.select()
			.from(event)
			.where(eq(event.runId, run.id));
		expect(after).toHaveLength(before.length);
		expect(await statusOf(restarted, a.spaceId, run.id)).toBe("waiting");
	});

	test("an ended step's transcript comes from the Host's archive once, and is kept here", async () => {
		const files = new Map<string, string>();
		const fetched: string[] = [];
		const relay: Relay = {
			command: async () => {},
			addProject: async () => ({ projectId: "p" }),
			addWithoutFolder: async () => ({ projectId: "p" }),
			addClone: async () => {},
			reachable: async () => false,
			archiveGet: async (ref) => {
				if (ref.kind === "content") return null;
				fetched.push(ref.kind === "checkpoint" ? ref.kind : ref.stepId);
				return ref.kind === "transcript"
					? (files.get(ref.stepId) ?? null)
					: null;
			},
			archivePut: async () => true,
			inStep: async () => "in step" as const,
			startRun: async () => {
				throw new Error("not in this test");
			},
			offer: async () => {},
			withdrawOffer: async () => {},
			devices: async () => [],
			heldStarts: async () => [],
			startHeldNow: async () => ({ runId: "r" }),
			cancelHeld: async () => {},
		};
		const { engineA, engineB, run } = await waitingOnB(relay);
		for (const { id } of (
			await engineA.space(a.spaceId, NIGHT_SHIFT).getRun(run.id)
		).steps) {
			const ref = {
				kind: "transcript" as const,
				spaceId: a.spaceId,
				runId: run.id,
				stepId: id,
			};
			const content = await engineA.exchange.archive.own(ref);
			if (content !== null) files.set(id, content);
		}
		const hello = (await engineB.space(a.spaceId, NIGHT_SHIFT).getRun(run.id))
			.steps[0];
		const step = { spaceId: a.spaceId, runId: run.id, stepId: hello?.id ?? "" };
		const read = async () => {
			const texts: string[] = [];
			for await (const entry of engineB.exchange.feeds.entries(
				step,
				0,
				new AbortController().signal,
			)) {
				if (entry.event.type === "command-output") {
					texts.push(entry.event.text.trim());
				}
			}
			return texts;
		};
		expect(await read()).toEqual(["hello"]);
		expect(await read()).toEqual(["hello"]);
		expect(fetched).toEqual([step.stepId]);
		expect(
			await engineB.exchange.archive.read({ kind: "transcript", ...step }),
		).toBe(files.get(step.stepId) ?? "");
	});

	test("the Host keeps a command until its Walker reports it done", async () => {
		const engineA = engineOf(a);
		const { commands } = engineA.exchange;
		const changes: { spaceId: string; runId: string; walkerId: string }[] = [];
		const off = commands.onChanged((change) => changes.push(change));
		const kept = await commands.enqueue({
			kind: "signal.send",
			payload: { name: "go" },
			spaceId: a.spaceId,
			runId: "run-1",
			walkerId: "device-b",
			personId: "person-a",
		});
		expect(await commands.pendingFor("device-b")).toEqual([kept]);
		expect((await commands.pendingOf(["run-1"])).map((c) => c.id)).toEqual([
			kept.id,
		]);
		await commands.done(kept.id, "device-c", null);
		expect(await commands.pendingFor("device-b")).toHaveLength(1);
		await commands.done(kept.id, "device-b", null);
		expect(await commands.pendingFor("device-b")).toEqual([]);
		off();
		const run = { spaceId: a.spaceId, runId: "run-1", walkerId: "device-b" };
		expect(changes).toEqual([run, run]);
	});
});

describe("projects of a Space without a Clone here", () => {
	test("are listed with their flows, and what needs their folder says so", async () => {
		const engineA = engineOf(a);
		const engineB = engineOf(b);
		const { id: projectId } = await engineA
			.space(a.spaceId, NIGHT_SHIFT)
			.addProject({ repoPath: a.repoPath });
		await projectOnB(projectId);
		const listed = await engineB.space(a.spaceId, NIGHT_SHIFT).listProjects();
		expect(listed).toEqual([
			expect.objectContaining({ id: projectId, repoPath: null }),
		]);
		expect(listed[0]?.clones.some((c) => c.thisDevice)).toBe(false);
		expect(
			await engineB.space(a.spaceId, NIGHT_SHIFT).flows.list(projectId),
		).toEqual([]);
		expect(
			engineB
				.space(a.spaceId, NIGHT_SHIFT)
				.startRun({ projectId, flow: gateFlow }),
		).rejects.toThrow("not on this computer");
	});
});

describe("the Spaces of a Host", () => {
	test("a listed Space becomes a Space here, for this computer's Person, in the Host's role", async () => {
		const engineB = engineOf(b);
		const { hostSpaces } = engineB;
		const [person] = await b.db.select().from(user);
		const personId = person?.id as string;
		const host = { id: HOST, name: "studio" };
		await hostSpaces.update(
			host,
			[
				{ id: "space-mine", name: "Personal", personal: true, role: "owner" },
				{ id: "space-team", name: "Platform", personal: false, role: "member" },
				{ id: b.spaceId, name: "Hijack", personal: false, role: "viewer" },
			],
			personId,
		);
		expect(await hostSpaces.ofHost(HOST)).toEqual(
			expect.arrayContaining(["space-mine", "space-team"]),
		);
		expect(await hostSpaces.hostOf(b.spaceId)).toBeNull();
		expect(await hostSpaces.listed(HOST)).toEqual([
			{ id: "space-mine", name: "Personal on studio", personal: true },
			{ id: "space-team", name: "Platform", personal: false },
		]);
		const [mine] = await b.db
			.select()
			.from(organization)
			.where(eq(organization.id, "space-mine"));
		expect(mine).toMatchObject({ name: "Personal on studio", personal: false });
		const roleIn = async (spaceId: string) =>
			(
				await b.db
					.select({ role: member.role })
					.from(member)
					.where(
						and(
							eq(member.organizationId, spaceId),
							eq(member.userId, personId),
						),
					)
			)[0]?.role ?? null;
		expect(await roleIn("space-team")).toBe("member");
		expect(await roleIn(b.spaceId)).toBe("owner");

		await hostSpaces.update(
			host,
			[{ id: "space-mine", name: "Personal", personal: true, role: "owner" }],
			personId,
		);
		expect(await roleIn("space-team")).toBeNull();
		expect(await hostSpaces.hostOf("space-team")).toBeNull();
	});
});

describe("run logs", () => {
	test("an ingested event is in the run log as on disk", async () => {
		const runLog = testRunLog(b.db, {
			walkerId: b.deviceId,
			dataDir: b.dataDir,
		});
		const engineA = engineOf(a);
		const engineB = createTestPeerEngine(
			withPeers({
				db: b.db,
				harnesses: {},
				deviceId: b.deviceId,
				dataDir: b.dataDir,
				scheduler: false,
			}),
			{ runLog },
		);
		const { id: projectId } = await engineA
			.space(a.spaceId, NIGHT_SHIFT)
			.addProject({ repoPath: a.repoPath });
		await projectOnB(projectId);
		const run = await engineA
			.space(a.spaceId, NIGHT_SHIFT)
			.startRun({ projectId, flow: gateFlow });
		await untilStatus(engineA, a.spaceId, run.id, "waiting");
		const landed: string[] = [];
		runLog.onLanded((events) => landed.push(...events.map((e) => e.type)));
		await copyRows(engineA, engineB);
		expect(landed).toContain("GateOpened");
		await runLog.events(run.id);
		await expectRunLogsInSync(b.db, [runLog]);
	});
});
