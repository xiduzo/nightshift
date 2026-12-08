import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { join } from "node:path";
import type { Database } from "@nightshift/db";
import {
	agentSession,
	event,
	keptVariable,
	project,
	step,
} from "@nightshift/db/schema";
import { asc, eq } from "drizzle-orm";
import { testRunLog } from "../../testing/run-log";
import { insertRunRows } from "../../testing/run-rows";
import { createSandbox, type Sandbox } from "../../testing/test-support";
import type { EventInput, LoggedEvent } from "../events/events";
import { RUN_NOT_FOUND } from "../run-row/run-row";
import { foldRun } from "../state/fold-run";
import type { RunState } from "../state/run-state";
import { parseEventRow } from "./append";

let sandbox: Sandbox;
beforeEach(async () => {
	sandbox = await createSandbox();
	await sandbox.db
		.insert(project)
		.values({ id: "p", spaceId: sandbox.spaceId, name: "p" });
	await insertRunRows(
		sandbox.db,
		["r0", "r1", "r2", "open", "a", "b", "c"].map((id) => ({
			id,
			spaceId: sandbox.spaceId,
			projectId: "p",
			flow: "{}",
			title: id,
			worktreePath: "/w",
			branch: "b",
			baseRef: "main",
			walkerId: sandbox.deviceId,
			deviceId: sandbox.deviceId,
			deviceNames: JSON.stringify({ [sandbox.deviceId]: "Mac" }),
		})),
	);
});
afterEach(async () => {
	await sandbox.cleanup();
});

const eventsIn = (run: RunState) =>
	(run.started ? 1 : 0) +
	run.ends.length +
	(run.edges.get("")?.taken.length ?? 0);

const statusOf = (run: RunState) => run.status;

async function fromDb(runId: string): Promise<LoggedEvent[]> {
	const rows = await sandbox.db
		.select()
		.from(event)
		.where(eq(event.runId, runId))
		.orderBy(asc(event.seq));
	return rows.map(parseEventRow);
}

function heldReads(db: Database, held: Promise<void>): Database {
	const hold = (target: object): object =>
		new Proxy(target, {
			get(t, key) {
				const value = Reflect.get(t, key, t);
				if (typeof value !== "function") return value;
				if (key === "then") {
					return (
						onRows: (rows: unknown) => unknown,
						onError: (error: unknown) => unknown,
					) =>
						value
							.call(t, async (rows: unknown) => {
								await held;
								return rows;
							})
							.then(onRows, onError);
				}
				return (...args: unknown[]) => {
					const result = value.apply(t, args);
					return result && typeof result === "object" ? hold(result) : result;
				};
			},
		});
	return new Proxy(db, {
		get(t, key) {
			const value = Reflect.get(t, key, t);
			return key === "select"
				? (...args: unknown[]) => hold(value.apply(t, args))
				: value;
		},
	});
}

function countedReads(db: Database) {
	const counter = { selects: 0 };
	const counted = new Proxy(db, {
		get(t, key) {
			const value = Reflect.get(t, key, t);
			if (key !== "select") return value;
			return (...args: unknown[]) => {
				counter.selects++;
				return value.apply(t, args);
			};
		},
	});
	return { db: counted, counter };
}

const started = (runId: string): EventInput<"RunStarted"> => ({
	type: "RunStarted",
	runId,
	payload: {
		projectId: "p",
		flowName: "f",
		title: "t",
		start: "a",
		inputs: {},
	},
});
const ended = (runId: string): EventInput<"RunEnded"> => ({
	type: "RunEnded",
	runId,
	payload: { status: "finished", reason: null, endReason: "finished" },
});
const edge = (runId: string, n: number): EventInput<"EdgeTaken"> => ({
	type: "EdgeTaken",
	runId,
	payload: { edgeId: `e${n}`, from: "a", to: "b", outcome: "pass" },
});

describe("run log", () => {
	test("an append is kept as committed, with its seq and time", async () => {
		const log = testRunLog(sandbox.db, {
			walkerId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
		});
		await log.append(started("r1"));
		expect(await log.events("r1")).toEqual(await fromDb("r1"));
		const logged = await log.append(edge("r1", 1));
		expect(logged.seq).toBeGreaterThan(0);
		expect(await log.events("r1")).toEqual(await fromDb("r1"));
		expect((await log.events("r1")).at(-1)).toEqual(logged);
	});

	test("a run it forgets is read from the database again, with what changed there", async () => {
		const log = testRunLog(sandbox.db, {
			walkerId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
		});
		await log.append(started("r1"));
		expect(await log.events("r1")).toHaveLength(1);
		await sandbox.db
			.update(event)
			.set({
				payload: JSON.stringify({ ...started("r1").payload, title: "moved" }),
			})
			.where(eq(event.runId, "r1"));

		log.forget(["r1"]);

		const [first] = await log.events("r1");
		expect((first?.payload as { title?: string } | undefined)?.title).toBe(
			"moved",
		);
		expect(await log.events("r1")).toEqual(await fromDb("r1"));
	});

	test("a read is a copy: a later append does not change it", async () => {
		const log = testRunLog(sandbox.db, {
			walkerId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
		});
		await log.append(started("r1"));
		const before = await log.events("r1");
		await log.append(edge("r1", 1));
		expect(before).toHaveLength(1);
		expect(await log.events("r1")).toHaveLength(2);
	});

	test("concurrent appends to one run keep seq order", async () => {
		const log = testRunLog(sandbox.db, {
			walkerId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
		});
		await log.append(started("r1"));
		await log.events("r1");
		await Promise.all(
			Array.from({ length: 50 }, (_, n) => log.append(edge("r1", n))),
		);
		const events = await log.events("r1");
		expect(events).toEqual(await fromDb("r1"));
		expect(events.map((e) => e.seq)).toEqual(
			events.map((e) => e.seq).toSorted((a, b) => a - b),
		);
	});

	test("an append that comes while a run's log is read waits for the read, and lands in the log", async () => {
		let release = () => {};
		const held = new Promise<void>((resolve) => {
			release = resolve;
		});
		const log = testRunLog(heldReads(sandbox.db, held), {
			walkerId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
		});
		await testRunLog(sandbox.db, {
			walkerId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
		}).append(started("r1"));
		const read = log.events("r1");
		const appended = log.append(edge("r1", 1));
		release();
		await appended;
		expect(await read).toHaveLength(1);
		expect(await log.events("r1")).toEqual(await fromDb("r1"));
		expect(await log.events("r1")).toHaveLength(2);
	});

	test("derive does not keep a value read before an append landed", async () => {
		let release = () => {};
		const held = new Promise<void>((resolve) => {
			release = resolve;
		});
		const log = testRunLog(heldReads(sandbox.db, held), {
			walkerId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
		});
		await testRunLog(sandbox.db, {
			walkerId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
		}).append(started("r1"));
		const count = (run: RunState) => eventsIn(run);
		const counted = log.derive(["r1"], count);
		const appended = log.append(edge("r1", 1));
		release();
		await appended;
		expect((await counted).get("r1")).toBe(1);
		expect((await log.derive(["r1"], count)).get("r1")).toBe(2);
	});

	test("an append that throws leaves the log as it was", async () => {
		const log = testRunLog(sandbox.db, {
			walkerId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
		});
		await log.append(started("r1"));
		await log.events("r1");
		await sandbox.db.$client.execute(
			"CREATE TRIGGER refuse BEFORE INSERT ON event WHEN NEW.type = 'EdgeTaken' BEGIN SELECT RAISE(ABORT, 'refused'); END",
		);
		const statuses = await log.derive(["r1"], statusOf);
		await expect(log.append(edge("r1", 1))).rejects.toThrow();
		expect(await log.events("r1")).toEqual(await fromDb("r1"));
		expect(await log.events("r1")).toHaveLength(1);
		expect(await log.derive(["r1"], statusOf)).toEqual(statuses);
	});

	test("an append and the rows it names land in one batch, or not at all", async () => {
		const log = testRunLog(sandbox.db, {
			walkerId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
		});
		const projectRow = (id: string) =>
			sandbox.db
				.insert(project)
				.values({ id, spaceId: sandbox.spaceId, name: id });
		const projectIds = async () =>
			(await sandbox.db.select({ id: project.id }).from(project)).map(
				(row) => row.id,
			);
		const logged = await log.append(started("r1"), {
			before: [projectRow("kept")],
		});
		expect(await projectIds()).toContain("kept");
		expect(await log.events("r1")).toEqual([logged]);

		await sandbox.db.$client.execute(
			"CREATE TRIGGER refuse BEFORE INSERT ON event WHEN NEW.type = 'EdgeTaken' BEGIN SELECT RAISE(ABORT, 'refused'); END",
		);
		await expect(
			log.append(edge("r1", 1), { before: [projectRow("lost")] }),
		).rejects.toThrow();
		expect(await projectIds()).not.toContain("lost");
		await expect(
			log.append(ended("r1"), { after: [projectRow("kept")] }),
		).rejects.toThrow();
		expect(await log.events("r1")).toEqual([logged]);
		expect(await fromDb("r1")).toEqual([logged]);
	});

	test("ended runs are dropped least recently used first; open runs stay", async () => {
		const log = testRunLog(sandbox.db, {
			walkerId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
			maxIdleEvents: 4,
		});
		await log.append(started("open"));
		for (const runId of ["a", "b", "c"]) {
			await log.append(started(runId));
			await log.append(ended(runId));
		}
		await log.events("open");
		await log.events("a");
		await log.events("b");
		expect([...log.cached().keys()]).toEqual(["open", "a", "b"]);
		await log.events("a");
		await log.events("c");
		expect([...log.cached().keys()]).toEqual(["open", "a", "c"]);

		await log.append(edge("b", 1));
		expect(await log.events("b")).toEqual(await fromDb("b"));
		expect([...log.cached().keys()]).toEqual(["open", "b"]);
		expect(await log.events("a")).toEqual(await fromDb("a"));

		await log.append(ended("open"));
		await log.events("c");
		await log.events("b");
		expect(log.cached().has("open")).toBe(false);
	});

	test("derive keeps its value until the run's next append", async () => {
		const log = testRunLog(sandbox.db, {
			walkerId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
		});
		let calls = 0;
		const count = (run: RunState) => {
			calls++;
			return eventsIn(run);
		};
		await log.append(started("a"));
		await log.append(started("b"));
		await log.append(ended("b"));

		expect(await log.derive(["a", "b", "none"], count)).toEqual(
			new Map([
				["a", 1],
				["b", 2],
				["none", 0],
			]),
		);
		expect(calls).toBe(3);
		await log.derive(["a", "b"], count);
		expect(calls).toBe(3);

		await log.append(edge("a", 1));
		expect((await log.derive(["a", "b"], count)).get("a")).toBe(2);
		expect(calls).toBe(4);
	});

	test("an ended run it does not hold, past the last one read, leaves no events, state or value behind", async () => {
		const writer = testRunLog(sandbox.db, {
			walkerId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
		});
		for (const runId of ["a", "b"]) {
			await writer.append(started(runId));
			await writer.append(ended(runId));
		}
		const log = testRunLog(sandbox.db, {
			walkerId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
			maxIdleEvents: 0,
		});
		let calls = 0;
		const count = (run: RunState) => {
			calls++;
			return eventsIn(run);
		};
		await log.derive(["a", "b"], count);
		await log.state("a");
		await log.events("b");
		expect([...log.cached().keys()]).toEqual(["b"]);
		expect((await log.derive(["a", "b"], count)).get("b")).toBe(2);
		expect(calls).toBe(4);
	});

	test("reads at once of a log not in memory read it once, and derive once", async () => {
		const { db, counter } = countedReads(sandbox.db);
		await testRunLog(sandbox.db, {
			walkerId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
		}).append(started("r1"));
		const log = testRunLog(db, {
			walkerId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
		});
		let calls = 0;
		const count = (run: RunState) => {
			calls++;
			return eventsIn(run);
		};
		await log.derive([], count);
		const before = counter.selects;
		const [listed, gates, events] = await Promise.all([
			log.derive(["r1"], count),
			log.derive(["r1"], count),
			log.events("r1"),
			log.derive(["r1"], statusOf),
		]);
		expect(counter.selects - before).toBe(1);
		expect(calls).toBe(1);
		expect(listed.get("r1")).toBe(1);
		expect(gates.get("r1")).toBe(1);
		expect(events).toEqual(await fromDb("r1"));
	});

	test("every watcher of a run shares one derivation per append", async () => {
		const log = testRunLog(sandbox.db, {
			walkerId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
		});
		let calls = 0;
		const count = (run: RunState) => {
			calls++;
			return eventsIn(run);
		};
		await log.append(started("r1"));
		for (let n = 1; n <= 3; n++) {
			await log.append(edge("r1", n));
			const seen = await Promise.all(
				Array.from({ length: 5 }, () => log.derive(["r1"], count)),
			);
			expect(seen.map((values) => values.get("r1"))).toEqual(
				Array(5).fill(n + 1),
			);
			expect(calls).toBe(n);
		}
	});
});

describe("the rows an event implies", () => {
	const stepRow = (id: string) =>
		sandbox.db.select().from(step).where(eq(step.id, id));
	const sessionRow = (id: string) =>
		sandbox.db.select().from(agentSession).where(eq(agentSession.id, id));
	const started = (stepId: string) =>
		({
			type: "StepStarted",
			runId: "r1",
			stepId,
			payload: {
				nodeId: "n",
				nodeType: "agent",
				visit: 1,
				transcriptPath: `/t/${stepId}.ndjson`,
				logPath: null,
				scope: null,
				deviceId: "d-here",
			},
		}) satisfies EventInput<"StepStarted">;

	test("StepStarted writes the step's row, SessionStarted the session's, HarnessSessionAssigned its harness id", async () => {
		const log = testRunLog(sandbox.db, {
			walkerId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
		});
		await log.append(started("s1"));
		expect(await stepRow("s1")).toMatchObject([
			{
				id: "s1",
				spaceId: sandbox.spaceId,
				runId: "r1",
				nodeId: "n",
				nodeType: "agent",
				visit: 1,
				transcriptPath: "/t/s1.ndjson",
				deviceId: "d-here",
			},
		]);
		await log.append({
			type: "SessionStarted",
			runId: "r1",
			stepId: "s1",
			sessionId: "s1-a",
			payload: { prompt: "Go", resumeSessionId: null, harness: "claude-code" },
		});
		expect(await sessionRow("s1-a")).toMatchObject([
			{
				id: "s1-a",
				spaceId: sandbox.spaceId,
				runId: "r1",
				stepId: "s1",
				harnessSessionId: null,
			},
		]);
		await log.append({
			type: "HarnessSessionAssigned",
			runId: "r1",
			stepId: "s1",
			sessionId: "s1-a",
			payload: { harnessSessionId: "h-1", model: "sonnet" },
		});
		expect((await sessionRow("s1-a"))[0]?.harnessSessionId).toBe("h-1");
	});

	test("StepEnded saves the kept values it names, for the run's project; the row and the event land together", async () => {
		const log = testRunLog(sandbox.db, {
			walkerId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
		});
		await log.append(started("s1"));
		await log.append({
			type: "StepEnded",
			runId: "r1",
			stepId: "s1",
			payload: {
				outcome: "pass",
				outputs: {},
				error: null,
				variables: { count: 2, scratch: "x" },
				kept: { flowName: "nightly", names: ["count"] },
			},
		});
		const kept = await sandbox.db.select().from(keptVariable);
		expect(kept).toMatchObject([
			{
				spaceId: sandbox.spaceId,
				projectId: "p",
				flowName: "nightly",
				name: "count",
				value: "2",
				runId: "r1",
				stepId: "s1",
			},
		]);
	});

	test("a row written before its event stays as it was", async () => {
		const log = testRunLog(sandbox.db, {
			walkerId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
		});
		await sandbox.db.insert(step).values({
			id: "s1",
			spaceId: sandbox.spaceId,
			runId: "r1",
			nodeId: "earlier",
			nodeType: "command",
			visit: 1,
			transcriptPath: "/t/own.ndjson",
			deviceId: "d1",
		});
		await log.append(started("s1"));
		expect(await stepRow("s1")).toMatchObject([
			{ nodeId: "earlier", transcriptPath: "/t/own.ndjson" },
		]);
		expect((await fromDb("r1")).map((e) => e.type)).toEqual(["StepStarted"]);
	});
});

describe("the run state", () => {
	test("each append applies its event to the state; a state given out never changes", async () => {
		const log = testRunLog(sandbox.db, {
			walkerId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
		});
		await log.append(started("r1"));
		const before = await log.state("r1");
		const kept = structuredClone(before);
		await log.append(edge("r1", 1));
		await log.append({
			type: "StepStarted",
			runId: "r1",
			stepId: "s1",
			payload: {
				nodeId: "a",
				nodeType: "agent",
				visit: 1,
				transcriptPath: "t",
				deviceId: "d1",
				logPath: null,
			},
		});
		await log.append({
			type: "StepEnded",
			runId: "r1",
			stepId: "s1",
			payload: { outcome: "pass", outputs: {}, error: null },
		});
		await log.append(ended("r1"));
		const after = await log.state("r1");
		expect(before).toEqual(kept);
		expect(after).not.toBe(before);
		expect(after).toEqual(foldRun(await log.events("r1")));
		expect(statusOf(after)).toBe("finished");
	});
});

describe("event identity: (walker, walker seq)", () => {
	const identities = async () =>
		sandbox.db
			.select({
				seq: event.seq,
				walkerId: event.walkerId,
				walkerSeq: event.walkerSeq,
			})
			.from(event)
			.orderBy(asc(event.seq));

	test("each Walker counts its own events from 1; the local seq orders them all", async () => {
		const here = testRunLog(sandbox.db, {
			walkerId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
		});
		const studio = testRunLog(sandbox.db, {
			walkerId: "studio",
			dataDir: sandbox.dataDir,
		});
		await here.append(started("r1"));
		await studio.append(started("r2"));
		await here.append(edge("r1", 1));
		await studio.append(edge("r2", 1));
		await here.append(edge("r1", 2));

		expect(await here.walkerId()).toBe(sandbox.deviceId);
		expect(await identities()).toEqual([
			{ seq: 1, walkerId: sandbox.deviceId, walkerSeq: 1 },
			{ seq: 2, walkerId: "studio", walkerSeq: 1 },
			{ seq: 3, walkerId: sandbox.deviceId, walkerSeq: 2 },
			{ seq: 4, walkerId: "studio", walkerSeq: 2 },
			{ seq: 5, walkerId: sandbox.deviceId, walkerSeq: 3 },
		]);
	});

	test("appends at once never share a number", async () => {
		const log = testRunLog(sandbox.db, {
			walkerId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
		});
		await Promise.all(
			Array.from({ length: 20 }, (_, i) => log.append(edge(`r${i % 3}`, i))),
		);
		const numbers = (await identities()).map((row) => row.walkerSeq);
		expect(numbers.toSorted((a, b) => a - b)).toEqual(
			Array.from({ length: 20 }, (_, i) => i + 1),
		);
	});
});

describe("the log's doors to a run's row and files", () => {
	test("files names the files of a run's steps under this computer's data folder", () => {
		const log = testRunLog(sandbox.db, {
			walkerId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
		});
		const files = log.files("r1");
		const own = join(sandbox.dataDir, "transcripts", "r1", "s1.ndjson");
		expect(files.transcript("s1")).toBe(own);
		expect(files.commandLog("s1")).toBe(
			join(sandbox.dataDir, "logs", "r1", "s1.log"),
		);
		expect(files.serviceLog("s1")).toBe(
			join(sandbox.dataDir, "logs", "r1", "s1.service.log"),
		);
		expect(files.transcriptToRead("s1", "")).toBe(own);
		expect(files.transcriptToRead("s1", own)).toBe(own);
	});

	test("row gives the run's row, and refuses a run that is not here", async () => {
		const log = testRunLog(sandbox.db, {
			walkerId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
		});
		expect((await log.row("r1")).id).toBe("r1");
		expect(log.row("missing")).rejects.toThrow(RUN_NOT_FOUND);
	});

	test("walkedHere says whether a run's row names this log's Walker", async () => {
		const log = testRunLog(sandbox.db, {
			walkerId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
		});
		expect(await log.walkedHere({ walkerId: sandbox.deviceId })).toBe(true);
		expect(await log.walkedHere({ walkerId: "studio" })).toBe(false);
	});
});

describe("a landed listener that throws", () => {
	test("leaves a trace in the log, and the next listener still hears the event", async () => {
		const warned: { line: string; error: unknown }[] = [];
		const log = testRunLog(sandbox.db, {
			walkerId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
			warn: (line, error) => warned.push({ line, error }),
		});
		const broken = new Error("listener broke");
		const heard: number[] = [];
		log.onLanded(() => {
			throw broken;
		});
		log.onLanded((events) => heard.push(events.length));
		await log.append(started("r1"));
		expect(heard).toEqual([1]);
		expect(warned).toHaveLength(1);
		expect(warned[0]?.error).toBe(broken);
	});
});
