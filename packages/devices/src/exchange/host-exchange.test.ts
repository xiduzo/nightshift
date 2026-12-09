import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import type { Role } from "@nightshift/auth";
import {
	answerCost,
	event,
	organization,
	project as projectTable,
	run as runTable,
	step as stepTable,
	user,
} from "@nightshift/db/schema";
import {
	createSpaceDocuments,
	NeedsApp,
	NIGHT_SHIFT,
	type SentAnswerCost,
	type SpaceDocuments,
} from "@nightshift/engine";
import {
	answerCostsOn,
	createSandbox,
	insertRunRows,
	type Sandbox,
	testRunLog,
	waitFor,
} from "@nightshift/engine/testing";
import { FLOW_VERSION } from "@nightshift/flows";
import { asDate, now as timeNow } from "@nightshift/time";
import { ORPCError } from "@orpc/server";
import type { Caller, SyncBatch } from "../contract";
import type { DeviceRegistry, PairedDevice } from "../devices/registry";
import { callerOf, createTestPeerEngine, withPeers } from "../testing";
import { deviceDirectory } from "../wire-peers-directory";
import type { PeerEngine } from "../wire-peers-engine";
import { createWorkHub } from "../work";
import { shareAnswerCosts } from "./answer-costs";
import { createHostExchange } from "./host-exchange";
import type { HostExchange } from "./types";

const EMPTY_FLOW = {
	hash: createHash("sha3-256").update("{}").digest("hex"),
	json: "{}",
};

let sandbox: Sandbox;
let runLog: ReturnType<typeof testRunLog>;
let engine: PeerEngine;
let documents: SpaceDocuments;
let ownerId: string;
let projectId: string;
beforeEach(async () => {
	sandbox = await createSandbox();
	runLog = testRunLog(sandbox.db, {
		walkerId: sandbox.deviceId,
		dataDir: sandbox.dataDir,
	});
	documents = createSpaceDocuments({
		db: sandbox.db,
		directory: deviceDirectory(sandbox.db),
	});
	engine = createTestPeerEngine(
		withPeers({
			db: sandbox.db,
			harnesses: {},
			deviceId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
			scheduler: false,
			spaceDocuments: documents,
		}),
		{ runLog },
	);
	const [owner] = await sandbox.db.select().from(user);
	ownerId = owner?.id as string;
	await sandbox.db
		.insert(user)
		.values({ id: "colleague", name: "Colleague", email: "c@example.invalid" });
	projectId = (
		await engine
			.space(sandbox.spaceId, NIGHT_SHIFT)
			.addProject({ repoPath: sandbox.repoPath })
	).id;
});
afterEach(() => sandbox.cleanup());

const owners = (): Record<string, string> => ({
	"device-mine": ownerId,
	"device-colleague": "colleague",
	"device-stranger": "stranger",
});

const registry: Pick<DeviceRegistry, "get" | "describe"> = {
	async get(id: string): Promise<PairedDevice | null> {
		const ownerId = owners()[id];
		if (!ownerId) return null;
		return {
			id,
			name: id,
			platform: "test",
			ownerId,
			homeHost: null,
			lastSeenAt: null,
			online: true,
			pairedAt: 0,
			revokedAt: null,
		};
	},
	describe: async () => {},
};

const roleOf = (personId: string): Role | null =>
	personId === ownerId ? "owner" : personId === "colleague" ? "member" : null;

function keyOf(deviceId: string, personId: string, role?: Role): Caller {
	const found = role ?? roleOf(personId);
	return callerOf(
		{
			keyId: `key-${deviceId}`,
			deviceId,
			personId,
			permissions: { sync: ["pull", "push"], archive: ["put", "get"] },
		},
		{ roles: found ? { [sandbox.spaceId]: found } : {} },
	);
}

function host() {
	return createHostExchange({
		db: sandbox.db,
		engine,
		registry,
		selfId: sandbox.deviceId,
		ownerId,
		work: createWorkHub(),
	});
}

const commandFlow = {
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
	],
	edges: [],
} as never;

async function batchFor(
	exchange: HostExchange,
	caller: Caller,
): Promise<Pick<SyncBatch, "rows" | "follows">> {
	const over = new AbortController();
	const stream = exchange
		.stream(caller, { cursors: {} }, over.signal)
		[Symbol.asyncIterator]();
	const first = await Promise.race([
		stream.next(),
		Bun.sleep(200).then(() => null),
	]);
	over.abort();
	return (
		first?.value ?? {
			rows: {
				runs: [],
				flows: [],
				steps: [],
				sessions: [],
				events: [],
				spends: [],
			},
			follows: [],
		}
	);
}

describe("a Walker's paths", () => {
	test("are served to its owner's Devices only", async () => {
		const started = await engine
			.space(sandbox.spaceId, NIGHT_SHIFT)
			.startRun({ projectId, flow: commandFlow });
		await waitFor(
			async () =>
				(await engine.space(sandbox.spaceId, NIGHT_SHIFT).getRun(started.id))
					.status === "finished",
		);
		const mine = await batchFor(host(), keyOf("device-mine", ownerId));
		const theirs = await batchFor(
			host(),
			keyOf("device-colleague", "colleague"),
		);
		const payload = (rows: typeof mine.rows, type: string) =>
			JSON.parse(rows.events.find((e) => e.type === type)?.payload ?? "{}");

		expect(payload(mine.rows, "WorktreeCreated").worktreePath).toContain(
			sandbox.root,
		);
		expect(payload(mine.rows, "StepStarted").transcriptPath).toContain(
			sandbox.dataDir,
		);

		expect(theirs.rows.runs[0]?.worktreePath).toBe("");
		expect(theirs.rows.steps[0]?.transcriptPath).toBe("");
		expect(payload(theirs.rows, "WorktreeCreated").worktreePath).toBe("");
		expect(payload(theirs.rows, "StepStarted")).toMatchObject({
			transcriptPath: "",
			logPath: "",
		});
		expect(JSON.stringify(theirs.rows)).not.toContain(sandbox.root);
	});

	test("of another Person's Device never land in the Host's Replica", async () => {
		const now = timeNow();
		const rows = {
			runs: [
				{
					id: "run-colleague",
					spaceId: sandbox.spaceId,
					projectId,
					flowName: null,
					flowHash: EMPTY_FLOW.hash,
					bodyFlowsHash: EMPTY_FLOW.hash,
					flowRevision: null,
					bodyFlowRevisions: "{}",
					title: "Theirs",
					worktreePath: "/home/colleague/app-wt",
					branch: "nightshift/theirs",
					baseRef: "main",
					walkerId: "device-colleague",
					startedBy: "colleague",
					deviceId: "device-colleague",
					deviceNames: JSON.stringify({ "device-colleague": "Laptop" }),
					fallbacks: null,
					createdAt: now,
				},
			],
			flows: [EMPTY_FLOW],
			spends: [],
			steps: [
				{
					id: "step-colleague",
					spaceId: sandbox.spaceId,
					runId: "run-colleague",
					nodeId: "hello",
					nodeType: "command",
					visit: 1,
					transcriptPath: "/home/colleague/.nightshift/t.ndjson",
					deviceId: "device-colleague",
					createdAt: now,
				},
			],
			sessions: [],
			events: [
				{
					spaceId: sandbox.spaceId,
					runId: "run-colleague",
					stepId: null,
					sessionId: null,
					type: "WorktreeCreated",
					payload: JSON.stringify({
						worktreePath: "/home/colleague/app-wt",
						branch: "nightshift/theirs",
						baseRef: "main",
					}),
					at: now,
					walkerId: "device-colleague",
					walkerSeq: 1,
				},
				{
					spaceId: sandbox.spaceId,
					runId: "run-colleague",
					stepId: "step-colleague",
					sessionId: null,
					type: "StepStarted",
					payload: JSON.stringify({
						nodeId: "hello",
						nodeType: "command",
						visit: 1,
						transcriptPath: "/home/colleague/.nightshift/t.ndjson",
						logPath: "/home/colleague/.nightshift/t.log",
					}),
					at: now,
					walkerId: "device-colleague",
					walkerSeq: 2,
				},
			],
		};
		await host().push(keyOf("device-colleague", "colleague"), rows);
		const kept = JSON.stringify({
			runs: await sandbox.db.select().from(runTable),
			steps: await sandbox.db.select().from(stepTable),
			events: await sandbox.db.select().from(event),
		});
		expect(kept).toContain("run-colleague");
		expect(kept).toContain("nightshift/theirs");
		expect(kept).not.toContain("/home/colleague");
	});
});

describe("live transcripts", () => {
	async function colleagueRun() {
		const now = timeNow();
		await host().push(keyOf("device-colleague", "colleague"), {
			runs: [
				{
					id: "run-live",
					spaceId: sandbox.spaceId,
					projectId,
					flowName: null,
					flowHash: EMPTY_FLOW.hash,
					bodyFlowsHash: EMPTY_FLOW.hash,
					flowRevision: null,
					bodyFlowRevisions: "{}",
					title: "Live",
					worktreePath: "",
					branch: "nightshift/live",
					baseRef: "main",
					walkerId: "device-colleague",
					startedBy: "colleague",
					deviceId: "device-colleague",
					deviceNames: JSON.stringify({ "device-colleague": "Laptop" }),
					fallbacks: null,
					createdAt: now,
				},
			],
			flows: [EMPTY_FLOW],
			spends: [],
			steps: [
				{
					id: "step-live",
					spaceId: sandbox.spaceId,
					runId: "run-live",
					nodeId: "hello",
					nodeType: "command",
					visit: 1,
					transcriptPath: "",
					deviceId: "device-colleague",
					createdAt: now,
				},
			],
			sessions: [],
			events: [
				{
					spaceId: sandbox.spaceId,
					runId: "run-live",
					stepId: "step-live",
					sessionId: null,
					type: "StepStarted",
					payload: JSON.stringify({
						nodeId: "hello",
						nodeType: "command",
						visit: 1,
						transcriptPath: "",
						logPath: "",
					}),
					at: now,
					walkerId: "device-colleague",
					walkerSeq: 1,
				},
			],
		});
		return { spaceId: sandbox.spaceId, runId: "run-live", stepId: "step-live" };
	}

	const entry = (seq: number) =>
		({
			seq,
			stepId: "step-live",
			sessionId: null,
			at: timeNow(),
			event: { type: "command-output", stream: "stdout", text: `line ${seq}` },
		}) as never;

	test("a Member follows a step its Walker sends while someone follows it", async () => {
		const step = await colleagueRun();
		const exchange = host();
		const walker = keyOf("device-colleague", "colleague");
		expect((await batchFor(exchange, walker)).follows).toEqual([]);

		const controller = new AbortController();
		const got: number[] = [];
		const following = (async () => {
			for await (const e of exchange.archiveFollow(
				keyOf("device-mine", ownerId),
				{ step, afterSeq: 0 },
				controller.signal,
			)) {
				got.push(e.seq);
			}
		})();
		await waitFor(
			async () => (await batchFor(exchange, walker)).follows.length === 1,
		);
		expect((await batchFor(exchange, walker)).follows).toEqual([
			{ ...step, afterSeq: 0 },
		]);

		await expect(
			exchange.archiveTail(keyOf("device-mine", ownerId), {
				step,
				entries: [entry(1)],
				ended: false,
			}),
		).rejects.toThrow("only archive the runs it walks");

		await exchange.archiveTail(walker, {
			step,
			entries: [entry(1), entry(2)],
			ended: false,
		});
		await waitFor(() => got.length === 2);
		await exchange.archiveTail(walker, {
			step,
			entries: [entry(2), entry(3)],
			ended: true,
		});
		await following;
		expect(got).toEqual([1, 2, 3]);
		expect((await batchFor(exchange, walker)).follows).toEqual([]);
		controller.abort();
	});

	async function logged(type: "StepEnded" | "StepReopened", walkerSeq: number) {
		await host().push(keyOf("device-colleague", "colleague"), {
			runs: [],
			flows: [EMPTY_FLOW],
			spends: [],
			steps: [],
			sessions: [],
			events: [
				{
					spaceId: sandbox.spaceId,
					runId: "run-live",
					stepId: "step-live",
					sessionId: null,
					type,
					payload: JSON.stringify(
						type === "StepEnded"
							? { outcome: "pass", outputs: { visit: 1 }, error: null }
							: { prompt: null },
					),
					at: timeNow(),
					walkerId: "device-colleague",
					walkerSeq,
				},
			],
		});
	}

	test("the Host serves a step's copy only of the end its log knows, and an older Walker's copy as before", async () => {
		const step = await colleagueRun();
		const exchange = host();
		const walker = keyOf("device-colleague", "colleague");
		const reader = keyOf("device-mine", ownerId);
		const ref = { kind: "transcript" as const, ...step };

		await logged("StepEnded", 2);
		await exchange.archivePut(walker, {
			ref,
			content: "first end",
			stamp: { opening: 1, ended: true },
		});
		expect(await exchange.archiveGet(reader, { ref })).toBe("first end");

		await logged("StepReopened", 3);
		await logged("StepEnded", 4);
		expect(await exchange.archiveGet(reader, { ref })).toBeNull();
		await exchange.archivePut(walker, {
			ref,
			content: "second end",
			stamp: { opening: 2, ended: true },
		});
		expect(await exchange.archiveGet(reader, { ref })).toBe("second end");

		await exchange.archivePut(walker, { ref, content: "unstamped" });
		expect(await exchange.archiveGet(reader, { ref })).toBe("unstamped");
	});

	test("a Person who is not a Member of the run's Space is refused", async () => {
		const step = await colleagueRun();
		const follow = async () => {
			for await (const _ of host().archiveFollow(
				keyOf("device-stranger", "stranger"),
				{ step, afterSeq: 0 },
				new AbortController().signal,
			)) {
			}
		};
		await expect(follow()).rejects.toThrow("not a member");
		expect(
			(await batchFor(host(), keyOf("device-colleague", "colleague"))).follows,
		).toEqual([]);
	});
});

const gateFlow = (lockScreen: boolean) =>
	({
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
				lockScreen,
			},
		],
		edges: [{ id: "e1", from: "hello", outcome: "pass", to: "ship" }],
	}) as never;

describe("a Command for a run this Host walks (the Host door)", () => {
	async function waitingRun(lockScreen: boolean) {
		const view = engine.space(sandbox.spaceId, NIGHT_SHIFT);
		const started = await view.startRun({
			projectId,
			flow: gateFlow(lockScreen),
		});
		const gate = await waitFor(async () =>
			(await view.listGates()).find((g) => g.runId === started.id),
		);
		return { runId: started.id, stepId: gate.stepId };
	}

	test("refuses an answer from the lock screen to a Gate not marked for it, which the Device did not check", async () => {
		const { runId, stepId } = await waitingRun(false);
		const refused = await host()
			.command(keyOf("device-mine", ownerId), {
				kind: "gate.resolve",
				runId,
				payload: { stepId, choice: "approve", via: "lock_screen" },
			})
			.then(
				() => null,
				(error: unknown) => error,
			);
		expect(refused).toBeInstanceOf(NeedsApp);
		expect(refused).toMatchObject({
			kind: "forbidden",
			message: "Open this Gate in Night Shift to answer it.",
		});
		expect(
			(await engine.space(sandbox.spaceId, NIGHT_SHIFT).getRun(runId)).status,
		).toBe("waiting");
	});

	test("takes an answer from the lock screen to a Gate marked for it", async () => {
		const { runId, stepId } = await waitingRun(true);
		await host().command(keyOf("device-mine", ownerId), {
			kind: "gate.resolve",
			runId,
			payload: { stepId, choice: "approve", via: "lock_screen" },
		});
		await waitFor(
			async () =>
				(await engine.space(sandbox.spaceId, NIGHT_SHIFT).getRun(runId))
					.status === "finished",
		);
	});
});

describe("the Commands that wait for a Device", () => {
	test("come on their own stream, again each time they change", async () => {
		const key = keyOf("device-mine", ownerId);
		const kept = await engine.exchange.commands.enqueue({
			kind: "signal.send",
			payload: { name: "go" },
			spaceId: sandbox.spaceId,
			runId: "run-1",
			walkerId: "device-mine",
			personId: ownerId,
		});
		const stop = new AbortController();
		try {
			const commands = host()
				.commands(key, stop.signal)
				[Symbol.asyncIterator]();
			expect((await commands.next()).value).toEqual({ commands: [kept] });
			const next = commands.next();
			await engine.exchange.commands.done(kept.id, "device-mine", null);
			expect((await next).value).toEqual({ commands: [] });
		} finally {
			stop.abort();
		}
	});
});

describe("the Commands that wait for other Devices", () => {
	test("reach the other Devices of the Space's Members, without what they carry, again each time they change", async () => {
		await sandbox.db.insert(organization).values({
			id: "space-other",
			name: "Other",
			slug: "space-other",
			createdAt: asDate(),
		});
		const keep = (spaceId: string, walkerId: string) =>
			engine.exchange.commands.enqueue({
				kind: "gate.resolve",
				payload: { stepId: "step-1", choice: "approve" },
				spaceId,
				runId: `run-of-${walkerId}-in-${spaceId}`,
				walkerId,
				personId: ownerId,
			});
		const forLaptop = await keep(sandbox.spaceId, "device-mine");
		await keep(sandbox.spaceId, "device-colleague");
		await keep("space-other", "device-mine");
		const stop = new AbortController();
		try {
			const pending = host()
				.pending(keyOf("device-colleague", "colleague"), stop.signal)
				[Symbol.asyncIterator]();
			expect((await pending.next()).value).toEqual({
				commands: [
					{
						id: forLaptop.id,
						spaceId: sandbox.spaceId,
						runId: forLaptop.runId,
						kind: "gate.resolve",
						createdAt: forLaptop.createdAt,
					},
				],
			});
			const next = pending.next();
			await engine.exchange.commands.done(forLaptop.id, "device-mine", null);
			expect((await next).value).toEqual({ commands: [] });

			const stranger = host()
				.pending(keyOf("device-stranger", "stranger"), stop.signal)
				[Symbol.asyncIterator]();
			expect((await stranger.next()).value).toEqual({ commands: [] });
		} finally {
			stop.abort();
		}
	});

	test("a change reaches only the Devices of its Space", async () => {
		await sandbox.db.insert(organization).values({
			id: "space-other",
			name: "Other",
			slug: "space-other",
			createdAt: asDate(),
		});
		const asked = new Map<string, number>();
		const counted = (caller: Caller): Caller => ({
			...caller,
			async spaces() {
				asked.set(caller.deviceId, (asked.get(caller.deviceId) ?? 0) + 1);
				return caller.spaces();
			},
		});
		const elsewhere = callerOf(
			{
				keyId: "key-device-elsewhere",
				deviceId: "device-elsewhere",
				personId: "stranger",
				permissions: { sync: ["pull", "push"], archive: ["put", "get"] },
			},
			{ roles: { "space-other": "member" } },
		);
		const stop = new AbortController();
		try {
			const same = host()
				.pending(counted(keyOf("device-colleague", "colleague")), stop.signal)
				[Symbol.asyncIterator]();
			const other = host()
				.pending(counted(elsewhere), stop.signal)
				[Symbol.asyncIterator]();
			expect((await same.next()).value).toEqual({ commands: [] });
			expect((await other.next()).value).toEqual({ commands: [] });
			const sameNext = same.next();
			void other.next();
			await waitFor(
				() =>
					asked.get("device-colleague") === 2 &&
					asked.get("device-elsewhere") === 2,
			);
			await sandbox.db.select().from(user);
			const kept = await engine.exchange.commands.enqueue({
				kind: "gate.resolve",
				payload: { stepId: "step-1", choice: "approve" },
				spaceId: sandbox.spaceId,
				runId: "run-of-device-mine",
				walkerId: "device-mine",
				personId: ownerId,
			});
			expect((await sameNext).value).toEqual({
				commands: [
					{
						id: kept.id,
						spaceId: sandbox.spaceId,
						runId: kept.runId,
						kind: "gate.resolve",
						createdAt: kept.createdAt,
					},
				],
			});
			await sandbox.db.select().from(user);
			expect(asked.get("device-colleague")).toBe(3);
			expect(asked.get("device-elsewhere")).toBe(2);
		} finally {
			stop.abort();
		}
	});
});

describe("a push the Host refuses", () => {
	const rowsOf = (walkerId: string, project = projectId) => ({
		runs: [
			{
				id: "run-pushed",
				spaceId: sandbox.spaceId,
				projectId: project,
				flowName: null,
				flowHash: EMPTY_FLOW.hash,
				bodyFlowsHash: EMPTY_FLOW.hash,
				flowRevision: null,
				bodyFlowRevisions: "{}",
				title: "Pushed",
				worktreePath: "",
				branch: "nightshift/pushed",
				baseRef: "main",
				walkerId,
				startedBy: ownerId,
				deviceId: walkerId,
				deviceNames: JSON.stringify({ [walkerId]: "Laptop" }),
				fallbacks: null,
				createdAt: timeNow(),
			},
		],
		flows: [EMPTY_FLOW],
		spends: [],
		steps: [],
		sessions: [],
		events: [
			{
				spaceId: sandbox.spaceId,
				runId: "run-pushed",
				stepId: null,
				sessionId: null,
				type: "RunStarted",
				payload: "{}",
				at: timeNow(),
				walkerId,
				walkerSeq: 1,
			},
		],
	});

	async function codeOf(promise: Promise<unknown>) {
		const error = await promise.then(
			() => null,
			(e: unknown) => e,
		);
		expect(error).toBeInstanceOf(ORPCError);
		return (error as ORPCError<string, unknown>).code;
	}

	test("is FORBIDDEN for another Walker's row, and CONFLICT for a project it lacks yet", async () => {
		const mine = keyOf("device-mine", ownerId);
		expect(await codeOf(host().push(mine, rowsOf("device-colleague")))).toBe(
			"FORBIDDEN",
		);
		expect(
			await codeOf(host().push(mine, rowsOf("device-mine", "project-later"))),
		).toBe("CONFLICT");
		expect(
			await codeOf(host().push(mine, { ...rowsOf("device-mine"), flows: [] })),
		).toBe("CONFLICT");
		expect(await sandbox.db.select().from(runTable)).toEqual([]);
		expect(await host().push(mine, rowsOf("device-mine"))).toEqual({
			events: 1,
		});
	});
});

describe("a Project a Device asks for", () => {
	test("a Member adds it to the Space document; the same remote comes back; a viewer and a stranger are refused", async () => {
		const colleague = keyOf("device-colleague", "colleague");
		const added = await host().addProject(colleague, {
			spaceId: sandbox.spaceId,
			name: "app",
			remote: "github.com/acme/app",
		});
		const document = await documents.open(sandbox.spaceId);
		expect(document.projects.get(added.projectId)).toMatchObject({
			name: "app",
			remote: "github.com/acme/app",
		});
		expect(
			await host().addProject(colleague, {
				spaceId: sandbox.spaceId,
				name: "app again",
				remote: "github.com/acme/app",
			}),
		).toEqual(added);

		const refused = (caller: Caller) =>
			host()
				.addProject(caller, {
					spaceId: sandbox.spaceId,
					name: "tools",
					remote: "github.com/acme/tools",
				})
				.then(
					() => null,
					(error: unknown) => error,
				);
		expect(
			await refused(keyOf("device-colleague", "colleague", "viewer")),
		).toBeInstanceOf(ORPCError);
		expect(await refused(keyOf("device-stranger", "stranger"))).toBeTruthy();
		expect(document.projects.size).toBe(2);
	});

	test("a Member adds one without a folder; a viewer is refused", async () => {
		const colleague = keyOf("device-colleague", "colleague");
		const added = await host().addWithoutFolder(colleague, {
			spaceId: sandbox.spaceId,
			name: "Leads",
		});
		const document = await documents.open(sandbox.spaceId);
		expect(document.projects.get(added.projectId)).toMatchObject({
			name: "Leads",
			remote: null,
			folder: false,
		});
		const again = await host().addWithoutFolder(colleague, {
			spaceId: sandbox.spaceId,
			name: "Leads",
		});
		expect(again.projectId).not.toBe(added.projectId);

		const error = await host()
			.addWithoutFolder(keyOf("device-colleague", "colleague", "viewer"), {
				spaceId: sandbox.spaceId,
				name: "Feeds",
			})
			.then(
				() => null,
				(e: unknown) => e,
			);
		expect(error).toBeInstanceOf(ORPCError);
		expect((error as ORPCError<string, unknown>).code).toBe("FORBIDDEN");
		expect(document.projects.size).toBe(3);
	});
});

describe("a Device's stream of rows", () => {
	test("wakes for another Walker's rows of its Person's Spaces only", async () => {
		await sandbox.db.insert(organization).values({
			id: "space-other",
			name: "Other",
			slug: "space-other",
			createdAt: asDate(),
		});
		await sandbox.db
			.insert(projectTable)
			.values({ id: "p-other", spaceId: "space-other", name: "other" });
		const runRow = (id: string, spaceId: string, ofProject: string) => ({
			id,
			spaceId,
			projectId: ofProject,
			flow: "{}",
			title: id,
			worktreePath: "/w",
			branch: "b",
			baseRef: "main",
			walkerId: sandbox.deviceId,
			deviceId: sandbox.deviceId,
			deviceNames: JSON.stringify({ [sandbox.deviceId]: "Mac" }),
		});
		await insertRunRows(sandbox.db, [
			runRow("run-shared", sandbox.spaceId, projectId),
			runRow("run-other", "space-other", "p-other"),
		]);
		const edge = (runId: string) => ({
			type: "EdgeTaken" as const,
			runId,
			payload: { edgeId: "e", from: "a", to: "b", outcome: "pass" },
		});
		const own = (walkerSeq: number) => ({
			spaceId: sandbox.spaceId,
			runId: "run-shared",
			stepId: null,
			sessionId: null,
			type: "EdgeTaken",
			payload: "{}",
			at: timeNow(),
			walkerId: "device-colleague",
			walkerSeq,
		});

		let reads = 0;
		const rowsAfter = engine.exchange.rowsAfter;
		engine.exchange.rowsAfter = (input) => {
			reads++;
			return rowsAfter(input);
		};
		const stop = new AbortController();
		try {
			const rows = host()
				.stream(
					keyOf("device-colleague", "colleague"),
					{ cursors: {} },
					stop.signal,
				)
				[Symbol.asyncIterator]();
			const next = rows.next();
			await waitFor(() => reads === 1, { label: "the first read" });

			await runLog.append(edge("run-other"));
			await runLog.ingest([own(1)]);
			await Bun.sleep(100);
			expect(reads).toBe(1);

			await runLog.append(edge("run-shared"));
			const batch = (await next).value;
			expect(reads).toBe(2);
			const events: SyncBatch["rows"]["events"] = batch
				? batch.rows.events
				: [];
			expect(events.map((e) => [e.runId, e.type])).toEqual([
				["run-shared", "EdgeTaken"],
			]);
		} finally {
			stop.abort();
			engine.exchange.rowsAfter = rowsAfter;
		}
	});
});

describe("what Night Shift's agents cost", () => {
	const sent = (key: string, spaceId = sandbox.spaceId): SentAnswerCost => ({
		key,
		spaceId,
		projectId,
		agent: "explainer",
		entry: "run.why",
		inputTokens: 100,
		outputTokens: 20,
		costUsd: 0.03,
		at: 1_000,
	});

	test("the Host keeps a Device's rows as that Device's and its Person's, and serves them to a Member", async () => {
		const mine = keyOf("device-mine", ownerId);
		const first = await host().answerCosts(mine, {
			rows: [sent("answer-01")],
			cursors: {},
		});
		expect(first.taken).toEqual(["answer-01"]);
		expect(first.rows.map((row) => [row.key, row.deviceId])).toEqual([
			["answer-01", "device-mine"],
		]);

		const theirs = await host().answerCosts(
			keyOf("device-colleague", "colleague"),
			{ rows: [sent("answer-02")], cursors: {} },
		);
		expect(
			theirs.rows.map((row) => [row.key, row.deviceId, row.personId]),
		).toEqual([
			["answer-01", "device-mine", ownerId],
			["answer-02", "device-colleague", "colleague"],
		]);
		expect(theirs.more).toBe(false);

		const next = await host().answerCosts(mine, {
			rows: [sent("answer-01")],
			cursors: { [sandbox.spaceId]: first.rows[0]?.seq ?? 0 },
		});
		expect(next.rows.map((row) => row.key)).toEqual(["answer-02"]);
		expect(await sandbox.db.select().from(answerCost)).toHaveLength(2);
	});

	test("a Person who is in no Space here gives nothing and gets nothing", async () => {
		await host().answerCosts(keyOf("device-mine", ownerId), {
			rows: [sent("answer-01")],
			cursors: {},
		});
		const answer = await host().answerCosts(
			keyOf("device-stranger", "stranger"),
			{ rows: [sent("answer-09")], cursors: {} },
		);
		expect(answer).toEqual({ taken: [], rows: [], more: false });
		expect(
			(await sandbox.db.select().from(answerCost)).map((row) => row.key),
		).toEqual(["answer-01"]);
	});

	test("an answer that does not fit is not stored: the loop ends, and the link starts it again", async () => {
		const stored: unknown[] = [];
		const loop = shareAnswerCosts({
			spaces: async () => ["space-1"],
			costs: {
				unsent: async () => [],
				cursors: async () => ({}),
				ingest: async (rows) => void stored.push(rows),
				sent: async (keys) => void stored.push(keys),
			},
			now: () => 1,
		});
		for (const odd of [
			undefined,
			{ taken: [], rows: [{ key: "x" }], more: false },
			{ taken: [1], rows: [], more: false },
		]) {
			await expect(
				loop(
					{ sync: { answerCosts: async () => odd } } as never,
					new AbortController().signal,
				),
			).rejects.toThrow("an answer that this computer cannot read");
		}
		expect(stored).toEqual([]);
	});

	test("a Device's loop gives its own answers and takes the others', and a second turn changes nothing", async () => {
		const device = await createSandbox();
		try {
			await sandbox.db.insert(answerCost).values({
				key: "answer-host",
				spaceId: sandbox.spaceId,
				personId: ownerId,
				agent: "builder",
				inputTokens: 1,
				outputTokens: 1,
				at: asDate(500),
			});
			await host().answerCosts(keyOf("device-colleague", "colleague"), {
				rows: [sent("answer-theirs")],
				cursors: {},
			});
			await device.db.insert(answerCost).values([
				{
					key: "answer-mine",
					spaceId: sandbox.spaceId,
					personId: "me-here",
					agent: "improver",
					inputTokens: 5,
					outputTokens: 5,
					at: asDate(2_000),
				},
				{
					key: "answer-elsewhere",
					spaceId: "a-local-space",
					personId: "me-here",
					agent: "improver",
					inputTokens: 5,
					outputTokens: 5,
					at: asDate(2_000),
				},
			]);

			let calls = 0;
			const stop = new AbortController();
			const loop = shareAnswerCosts({
				spaces: async () => [sandbox.spaceId],
				costs: answerCostsOn(device.db),
				now: () => 9_000,
				idleMs: 5,
			})(
				{
					sync: {
						answerCosts: async (input: {
							rows?: ReturnType<typeof sent>[];
							cursors?: Record<string, number>;
						}) => {
							calls++;
							return host().answerCosts(keyOf("device-mine", ownerId), {
								rows: input.rows ?? [],
								cursors: input.cursors ?? {},
							});
						},
					},
				} as never,
				stop.signal,
			);
			await waitFor(() => calls >= 3);
			stop.abort();
			await loop;

			const onHost = await sandbox.db.select().from(answerCost);
			expect(onHost.map((row) => [row.key, row.deviceId]).sort()).toEqual([
				["answer-host", null],
				["answer-mine", "device-mine"],
				["answer-theirs", "device-colleague"],
			]);
			const here = await device.db.select().from(answerCost);
			expect(
				here.map((row) => [row.key, row.deviceId, row.sentAt !== null]).sort(),
			).toEqual([
				["answer-elsewhere", null, false],
				["answer-host", sandbox.deviceId, true],
				["answer-mine", null, true],
				["answer-theirs", "device-colleague", true],
			]);
		} finally {
			await device.cleanup();
		}
	});
});
