import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { type FakeHarness, fakeHarness } from "@nightshift/agents/testing";
import {
	agentSession,
	event,
	member,
	organization,
	project,
	runCommand,
	run as runTable,
	step as stepTable,
	user,
} from "@nightshift/db/schema";
import type { RunStreamItem } from "@nightshift/engine";
import { NIGHT_SHIFT } from "@nightshift/engine";
import type { RunStatus } from "@nightshift/engine/run-status";
import {
	createSandbox,
	insertRunRows,
	joinSpace,
	type Sandbox,
	seedFlows,
	testRunLog,
	waitFor,
} from "@nightshift/engine/testing";
import type { Flow } from "@nightshift/flows";
import { FLOW_VERSION } from "@nightshift/flows";
import { asDate, now as timeNow } from "@nightshift/time";
import { and, eq } from "drizzle-orm";
import type { HostClient, RunRows } from "../contract";
import {
	onReplyMismatch,
	type ReplyMismatch,
} from "../contract/procedure/described";
import type { Link } from "../links";
import { httpsLink } from "../links/link";
import {
	createTestPeerEngine,
	type PairedReplicas,
	pairedReplicas,
	withPeers,
} from "../testing";
import type { PeerEngine } from "../wire-peers-engine";
import type { CommandsChange } from "./commands";
import {
	type AppliedCommands,
	createDeviceExchange,
	type DeviceExchange,
} from "./device-exchange";

let a: Sandbox;
let b: Sandbox;
let paired: PairedReplicas;
let agent: FakeHarness;
let projectId: string;
let exchange: DeviceExchange;
let periods: { stop(): Promise<void> }[];
let others: Sandbox[];
let mismatches: ReplyMismatch[];
let restoreReplies: () => void;

beforeEach(async () => {
	[a, b] = await Promise.all([createSandbox(), createSandbox()]);
	agent = fakeHarness((_input, call) =>
		call === 0
			? {
					steps: [
						{ type: "text", text: "first part", chunkSize: 100 },
						{ type: "wait", ms: 60_000 },
					],
				}
			: { steps: [{ type: "text", text: "second part", chunkSize: 100 }] },
	);
	paired = await pairedReplicas(a, b, {
		harnesses: { "claude-code": agent },
	});
	await joinSpace(b.db, a.spaceId, paired.personId, "owner");
	projectId = (
		await paired.host
			.space(a.spaceId, NIGHT_SHIFT)
			.addProject({ repoPath: a.repoPath })
	).id;
	exchange = deviceExchange();
	periods = [];
	others = [];
	mismatches = [];
	restoreReplies = onReplyMismatch((mismatch) => mismatches.push(mismatch));
});
afterEach(async () => {
	for (const period of periods) await period.stop();
	restoreReplies();
	await Promise.all([a, b, ...others].map((s) => s.cleanup()));
	expect(mismatches).toEqual([]);
});

function deviceExchange(
	engine: PeerEngine = paired.device,
	selfId: string = b.deviceId,
): DeviceExchange {
	return createDeviceExchange({
		engine,
		hostId: paired.hostId,
		selfId,
		projectWaitMs: 5_000,
		idleMs: 1_000,
	});
}

function online(
	client: HostClient = paired.memory.client(paired.key),
	on: DeviceExchange = exchange,
	streamBackoff = { firstMs: 5, maxMs: 20 },
) {
	const link = httpsLink({
		link: {
			hostId: paired.hostId,
			name: "A",
			addresses: ["memory"],
			certificate: null,
			fingerprint: null,
			role: "guest",
			personId: paired.personId,
			keyStore: "file",
			createdAt: 0,
			revokedAt: null,
		},
		key: "memory",
		clientFor: () => client,
		heartbeatMs: 20,
		firstBackoffMs: 5,
		maxBackoffMs: 20,
		streamBackoff,
	});
	const detach = on.attach(link);
	const period = {
		link,
		async stop() {
			detach();
			await link.close();
		},
	};
	periods.push(period);
	return period;
}

const status = (period: { link: Link }) => period.link.state().status;

const gateFlow = {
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

const agentFlow = {
	version: FLOW_VERSION,
	inputs: [],
	outputs: [],
	start: "work",
	nodes: [
		{
			id: "work",
			type: "agent",
			position: { x: 0, y: 0 },
			prompt: "Work.",
			harness: "claude-code",
			model: "sonnet",
			permissionMode: "acceptEdits",
			session: "fresh",
		},
	],
	edges: [],
} as Flow;

const quickFlow = {
	version: FLOW_VERSION,
	inputs: [],
	outputs: [],
	start: "hello",
	nodes: [
		{
			id: "hello",
			type: "command",
			position: { x: 0, y: 0 },
			command: "echo while the Host was away",
			stdout: "text",
		},
	],
	edges: [],
} as Flow;

const sayFlow = {
	version: FLOW_VERSION,
	inputs: [{ name: "item", type: "json", required: true }],
	outputs: [],
	start: "say",
	nodes: [
		{
			id: "say",
			type: "command",
			position: { x: 0, y: 0 },
			command: "echo item {{item.id}}",
			stdout: "text",
		},
	],
	edges: [],
};

function forEachFlow(): Flow {
	return {
		version: FLOW_VERSION,
		inputs: [],
		outputs: [],
		start: "loop",
		nodes: [
			{
				id: "loop",
				type: "call",
				position: { x: 0, y: 0 },
				flow: "say",
				inputs: {},
				each: {
					source: {
						kind: "command",
						command: `printf '%s' '[{"id":"1"},{"id":"2"},{"id":"3"}]'`,
					},
					as: "item",
					branch: "shared",
					haltOn: ["halt"],
				},
			},
		],
		edges: [],
	} as Flow;
}

function slowFlow(marker: string): Flow {
	return {
		version: FLOW_VERSION,
		inputs: [],
		outputs: [],
		start: "build",
		nodes: [
			{
				id: "build",
				type: "command",
				position: { x: 0, y: 0 },
				command: `echo first; while [ ! -f '${marker}' ]; do sleep 0.05; done; echo second`,
				stdout: "text",
			},
		],
		edges: [],
	} as Flow;
}

async function statusOn(engine: PeerEngine, runId: string) {
	try {
		return (await engine.space(a.spaceId, NIGHT_SHIFT).getRun(runId)).status;
	} catch {
		return null;
	}
}

function untilStatus(engine: PeerEngine, runId: string, status: RunStatus) {
	return waitFor(async () => (await statusOn(engine, runId)) === status, {
		label: `status ${status}`,
		timeoutMs: 15_000,
	});
}

async function eventsOf(sandbox: Sandbox, runId: string) {
	return (await sandbox.db.select().from(event).where(eq(event.runId, runId)))
		.map((e) => [e.walkerId, e.walkerSeq, e.type] as const)
		.sort((x, y) => (x[1] ?? 0) - (y[1] ?? 0));
}

async function walkOnB(flow: Flow, flows: Record<string, unknown> = {}) {
	await paired.projectOnDevice(projectId, { clone: true });
	await seedFlows(
		paired.device.space(a.spaceId, NIGHT_SHIFT),
		projectId,
		flows,
	);
	return paired.device
		.space(a.spaceId, NIGHT_SHIFT)
		.startRun({ projectId, flow });
}

async function commandOnA(id: string) {
	const [row] = await a.db
		.select()
		.from(runCommand)
		.where(eq(runCommand.id, id));
	return { done: row?.doneAt != null, error: row?.error ?? null };
}

function withSync(
	client: HostClient,
	sync: Partial<HostClient["sync"]>,
): HostClient {
	return { ...client, sync: { ...client.sync, ...sync } };
}

const outputOf = (items: RunStreamItem[]) =>
	items.flatMap((item) =>
		item.kind === "transcript" && item.entry.event.type === "command-output"
			? [item.entry.event.text.trim()]
			: [],
	);

const textOf = (items: RunStreamItem[], stepId: string) =>
	items
		.flatMap((item) =>
			item.kind === "transcript" && item.entry.stepId === stepId
				? [JSON.stringify(item.entry.event)]
				: [],
		)
		.join("\n");

function watchItems(engine: PeerEngine, runId: string) {
	const controller = new AbortController();
	const items: RunStreamItem[] = [];
	const done = (async () => {
		for await (const item of engine
			.space(a.spaceId, NIGHT_SHIFT)
			.watchRun(runId, { signal: controller.signal })) {
			items.push(item);
		}
	})().catch(() => {});
	return {
		items,
		async stop() {
			controller.abort();
			await done;
		},
	};
}

function watch(engine: PeerEngine, runId: string, afterSeq?: number) {
	const controller = new AbortController();
	const items: RunStreamItem[] = [];
	const done = (async () => {
		for await (const item of engine
			.space(a.spaceId, NIGHT_SHIFT)
			.watchRun(runId, {
				signal: controller.signal,
				...(afterSeq === undefined ? {} : { afterSeq }),
			})) {
			items.push(item);
		}
	})().catch(() => {});
	const seqs = () =>
		items.flatMap((item) =>
			item.kind === "transcript" ? [item.entry.seq] : [],
		);
	return {
		lines: () => outputOf(items),
		seqs,
		async stop() {
			controller.abort();
			await done;
		},
	};
}

async function desktopBesideB(
	wrap: (client: HostClient) => HostClient = (c) => c,
) {
	const c = await createSandbox();
	others.push(c);
	const desktop = await paired.pair(c, "C");
	await joinSpace(c.db, a.spaceId, paired.personId, "owner");
	await desktop.projectOnDevice(projectId);
	const run = await walkOnB(gateFlow);

	const held = Promise.withResolvers<void>();
	const client = paired.memory.client(paired.key);
	online(
		withSync(client, {
			commands: (async (input, options) => {
				await new Promise<void>((resolve, reject) => {
					held.promise.then(resolve);
					options?.signal?.addEventListener("abort", () =>
						reject(new Error("The stream stopped.")),
					);
				});
				return client.sync.commands(input, options);
			}) as HostClient["sync"]["commands"],
		}),
	);

	let answered = 0;
	const own = wrap(paired.memory.client(desktop.key));
	online(
		withSync(own, {
			pending: (async (input, options) => {
				try {
					const sets = await own.sync.pending(input, options);
					return (async function* () {
						for await (const set of sets) {
							answered++;
							yield set;
						}
					})();
				} catch (error) {
					answered++;
					throw error;
				}
			}) as HostClient["sync"]["pending"],
		}),
		deviceExchange(desktop.engine, c.deviceId),
	);
	await untilStatus(desktop.engine, run.id, "waiting");
	await waitFor(() => answered > 0, { label: "A's answer of what waits" });

	const changes: CommandsChange[] = [];
	desktop.engine.exchange.pendingOnHosts.onChanged((change) =>
		changes.push(change),
	);
	return {
		run,
		desktop,
		onC: desktop.engine.space(a.spaceId, {
			personId: paired.personId,
			door: "session",
		}),
		changes,
		release: () => held.resolve(),
	};
}

describe("the Device's exchange with its Host", () => {
	test("B's run lands on A by cursor, once, with its ended step's files and walk state in A's archive", async () => {
		const run = await walkOnB(quickFlow);
		online();
		await untilStatus(paired.host, run.id, "finished");
		await untilStatus(paired.device, run.id, "finished");

		const onA = await waitFor(async () => {
			const events = await eventsOf(a, run.id);
			return events.length === (await eventsOf(b, run.id)).length && events;
		});
		expect(onA).toEqual(await eventsOf(b, run.id));
		expect(new Set(onA.map((e) => e[1])).size).toBe(onA.length);

		const [step] = (
			await paired.device.space(a.spaceId, NIGHT_SHIFT).getRun(run.id)
		).steps;
		const ref = {
			spaceId: a.spaceId,
			runId: run.id,
			stepId: step?.id as string,
		};
		const archived = (kind: "transcript" | "log" | "checkpoint") =>
			paired.caller().then((caller) =>
				paired.hostExchange.archiveGet(caller, {
					ref:
						kind === "checkpoint"
							? { kind, spaceId: a.spaceId, runId: run.id }
							: { kind, ...ref },
				}),
			);
		await waitFor(async () => (await archived("checkpoint")) !== null, {
			label: "the walk state on A",
		});
		expect(await archived("transcript")).toContain("while the Host was away");
		expect(await archived("log")).not.toBeNull();
	});

	test("A's run lands on B; a batch whose project B lacks waits for it, and starts again from the same cursor", async () => {
		exchange = createDeviceExchange({
			engine: paired.device,
			hostId: paired.hostId,
			selfId: b.deviceId,
			projectWaitMs: 50,
		});
		const run = await paired.host
			.space(a.spaceId, NIGHT_SHIFT)
			.startRun({ projectId, flow: gateFlow });
		await untilStatus(paired.host, run.id, "waiting");

		const client = paired.memory.client(paired.key);
		let streams = 0;
		online(
			withSync(client, {
				stream: (input, options) => {
					streams++;
					return client.sync.stream(input, options);
				},
			}),
		);
		await waitFor(() => streams >= 3, { label: "a stream again" });
		expect(await paired.device.exchange.cursorsWith(paired.hostId)).toEqual({});
		expect(await statusOn(paired.device, run.id)).toBeNull();

		await paired.projectOnDevice(projectId);
		await untilStatus(paired.device, run.id, "waiting");
		expect(await eventsOf(b, run.id)).toEqual(await eventsOf(a, run.id));
	});

	for (const [what, change] of [
		["row", (e: object) => ({ ...e, at: "soon" })],
		["cursor", null],
	] as const) {
		test(`a batch with a ${what} that does not fit is not stored, and the stream starts again`, async () => {
			const run = await paired.host
				.space(a.spaceId, NIGHT_SHIFT)
				.startRun({ projectId, flow: gateFlow });
			await untilStatus(paired.host, run.id, "waiting");
			await paired.projectOnDevice(projectId);

			const client = paired.memory.client(paired.key);
			let streams = 0;
			online(
				withSync(client, {
					stream: (async (input: never, options: never) => {
						streams++;
						const batches = await client.sync.stream(input, options);
						return (async function* () {
							for await (const batch of batches) {
								yield change
									? {
											...batch,
											rows: {
												...batch.rows,
												events: batch.rows.events.map(change),
											},
										}
									: { ...batch, cursors: { s: { w: "last" } } };
							}
						})();
					}) as never,
				}),
			);
			await waitFor(() => streams >= 2, { label: "a stream again" });
			expect(await paired.device.exchange.cursorsWith(paired.hostId)).toEqual(
				{},
			);
			expect(await statusOn(paired.device, run.id)).toBeNull();
		});
	}

	test("a Gate answered on A travels to B as a Command; B applies it and the run finishes on both", async () => {
		const run = await walkOnB(gateFlow);
		online();
		await untilStatus(paired.host, run.id, "waiting");
		const gate = (
			await paired.host.space(a.spaceId, NIGHT_SHIFT).listGates()
		)[0];
		expect(gate?.walker.id).toBe(b.deviceId);

		await paired.host
			.space(a.spaceId, { personId: paired.personId, door: "session" })
			.act(run.id, {
				kind: "answer",
				stepId: gate?.stepId as string,
				choice: "approve",
			});
		await untilStatus(paired.device, run.id, "finished");
		await untilStatus(paired.host, run.id, "finished");
		expect(await paired.host.exchange.commands.pendingOf([run.id])).toEqual([]);
	});

	test("a resume on A travels to B as a Command: the run continues where B walks it", async () => {
		const run = await walkOnB(gateFlow);
		online();
		await untilStatus(paired.host, run.id, "waiting");
		const onA = paired.host.space(a.spaceId, {
			personId: paired.personId,
			door: "session",
		});
		await onA.act(run.id, { kind: "stop" });
		await untilStatus(paired.host, run.id, "stopped");

		await onA.act(run.id, { kind: "resume" });

		await untilStatus(paired.device, run.id, "waiting");
		await untilStatus(paired.host, run.id, "waiting");
		await waitFor(
			async () =>
				(await paired.host.exchange.commands.pendingOf([run.id])).length === 0,
			{ label: "the resume done" },
		);
	});

	test("a resume's follow-up prompt reaches the agent step B reopens", async () => {
		const run = await walkOnB(agentFlow);
		online();
		const onA = paired.host.space(a.spaceId, {
			personId: paired.personId,
			door: "session",
		});
		const step = await waitFor(
			async () =>
				(await paired.device.space(a.spaceId, NIGHT_SHIFT).getRun(run.id))
					.steps[0]?.id,
			{ label: "the step on B" },
		);
		const onDisk = join(b.dataDir, "transcripts", run.id, `${step}.ndjson`);
		await waitFor(
			async () =>
				(
					await Bun.file(onDisk)
						.text()
						.catch(() => "")
				).includes("first part"),
			{ label: "the first part on B" },
		);
		await untilStatus(paired.host, run.id, "running");
		await onA.act(run.id, { kind: "stop" });
		await untilStatus(paired.host, run.id, "stopped");

		await onA.act(run.id, { kind: "resume", prompt: "Go on." });

		await untilStatus(paired.device, run.id, "finished");
		const [resumed] = await b.db
			.select()
			.from(event)
			.where(and(eq(event.runId, run.id), eq(event.type, "RunResumed")));
		expect(JSON.parse(resumed?.payload as string)).toMatchObject({
			prompt: "Go on.",
			by: "person",
		});
	});

	test("a second resume waits for the first: one is on its way to B while B is away", async () => {
		const run = await walkOnB(gateFlow);
		const period = online();
		await untilStatus(paired.host, run.id, "waiting");
		const onA = paired.host.space(a.spaceId, {
			personId: paired.personId,
			door: "session",
		});
		await onA.act(run.id, { kind: "stop" });
		await untilStatus(paired.host, run.id, "stopped");
		await period.stop();

		await onA.act(run.id, { kind: "resume" });
		await expect(onA.act(run.id, { kind: "resume" })).rejects.toThrow(
			"already on its way",
		);
		expect(
			(await paired.host.exchange.commands.pendingOf([run.id])).length,
		).toBe(1);

		online();
		await untilStatus(paired.device, run.id, "waiting");
	});

	test("a resume on B travels to A, the Host that walks the run", async () => {
		await paired.projectOnDevice(projectId);
		const onA = paired.host.space(a.spaceId, {
			personId: paired.personId,
			door: "session",
		});
		const run = await onA.startRun({ projectId, flow: gateFlow });
		await untilStatus(paired.host, run.id, "waiting");
		await onA.act(run.id, { kind: "stop" });
		await untilStatus(paired.host, run.id, "stopped");
		online();
		await untilStatus(paired.device, run.id, "stopped");

		await paired.device
			.space(a.spaceId, { personId: paired.personId, door: "session" })
			.act(run.id, { kind: "resume" });

		await untilStatus(paired.host, run.id, "waiting");
		await untilStatus(paired.device, run.id, "waiting");
	});

	test("any Member of the Space resumes a run someone else started; a viewer does not", async () => {
		const run = await walkOnB(gateFlow);
		online();
		await untilStatus(paired.host, run.id, "waiting");
		await paired.host
			.space(a.spaceId, { personId: paired.personId, door: "session" })
			.act(run.id, { kind: "stop" });
		await untilStatus(paired.host, run.id, "stopped");
		const document = await paired.documents.open(a.spaceId);
		document.doc.transact(() => {
			document.members.set("viewer", { name: "Viewer", role: "viewer" });
			document.members.set("colleague", { name: "Colleague", role: "member" });
		});
		const { commands } = paired.host.exchange;
		const resume = (personId: string) =>
			commands.enqueue({
				kind: "run.resume",
				payload: {},
				spaceId: a.spaceId,
				runId: run.id,
				walkerId: b.deviceId,
				personId,
			});

		const viewer = await resume("viewer");
		await waitFor(async () => (await commandOnA(viewer.id)).done, {
			label: "the viewer's Command done",
		});
		expect(await commandOnA(viewer.id)).toEqual({
			done: true,
			error: "The person who asked may not do this in this Space.",
		});
		expect(await statusOn(paired.device, run.id)).toBe("stopped");

		const colleague = await resume("colleague");
		await waitFor(async () => (await commandOnA(colleague.id)).done, {
			label: "the colleague's Command done",
		});
		expect(await commandOnA(colleague.id)).toEqual({ done: true, error: null });
		await untilStatus(paired.device, run.id, "waiting");
	});

	test("a Command applied just before the link dropped is not applied again when it is back", async () => {
		const run = await walkOnB(gateFlow);
		const client = paired.memory.client(paired.key);
		const reported: (string | null)[] = [];
		let dropped = false;
		const period = online(
			withSync(client, {
				commandDone: async (input, options) => {
					if (!dropped) {
						dropped = true;
						paired.memory.down();
						throw new TypeError("The network connection was lost.");
					}
					reported.push(input.error);
					return client.sync.commandDone(input, options);
				},
			}),
		);
		await untilStatus(paired.host, run.id, "waiting");
		const gate = (
			await paired.host.space(a.spaceId, NIGHT_SHIFT).listGates()
		)[0];
		await paired.host
			.space(a.spaceId, { personId: paired.personId, door: "session" })
			.act(run.id, {
				kind: "answer",
				stepId: gate?.stepId as string,
				choice: "approve",
			});
		const [command] = await paired.host.exchange.commands.pendingOf([run.id]);
		await waitFor(() => dropped && status(period) === "offline", {
			label: "the link to drop",
		});
		await untilStatus(paired.device, run.id, "finished");
		expect((await commandOnA(command?.id as string)).done).toBe(false);

		paired.memory.up();
		await waitFor(async () => (await commandOnA(command?.id as string)).done, {
			label: "the Command done on A",
		});
		expect(await commandOnA(command?.id as string)).toEqual({
			done: true,
			error: null,
		});
		expect(reported).toEqual([null]);
		await untilStatus(paired.host, run.id, "finished");
	});

	test("a Command two streams take at once is applied once, and both report its one result", async () => {
		const run = await walkOnB(gateFlow);
		const applied: AppliedCommands = new Map();
		const both = Promise.withResolvers<void>();
		let holding = 0;
		let applies = 0;
		const slow: PeerEngine = {
			...paired.device,
			exchange: {
				...paired.device.exchange,
				async apply(command, engine) {
					await Promise.race([both.promise, Bun.sleep(5_000)]);
					return paired.device.exchange.apply(command, engine);
				},
			},
			runs: {
				...paired.device.runs,
				act(actor, request) {
					applies++;
					return paired.device.runs.act(actor, request);
				},
			},
		};
		const reported: (string | null)[] = [];
		const client = paired.memory.client(paired.key);
		const reporting = withSync(client, {
			commands: (async (input, options) => {
				const batches = await client.sync.commands(input, options);
				return (async function* () {
					for await (const batch of batches) {
						if (batch.commands.length > 0 && ++holding === 2) both.resolve();
						yield batch;
					}
				})();
			}) as HostClient["sync"]["commands"],
			commandDone: async (input, options) => {
				reported.push(input.error);
				return client.sync.commandDone(input, options);
			},
		});
		const pullOnly = withSync(reporting, {
			push: (_batch, options) =>
				new Promise((_, reject) =>
					options?.signal?.addEventListener("abort", () =>
						reject(new Error("The stream stopped.")),
					),
				),
		});
		for (const over of [reporting, pullOnly]) {
			online(
				over,
				createDeviceExchange({
					engine: slow,
					hostId: paired.hostId,
					selfId: b.deviceId,
					applied,
					projectWaitMs: 5_000,
					idleMs: 1_000,
				}),
			);
		}
		await untilStatus(paired.host, run.id, "waiting");
		const gate = (
			await paired.host.space(a.spaceId, NIGHT_SHIFT).listGates()
		)[0];
		await paired.host
			.space(a.spaceId, { personId: paired.personId, door: "session" })
			.act(run.id, {
				kind: "answer",
				stepId: gate?.stepId as string,
				choice: "approve",
			});
		const [command] = await paired.host.exchange.commands.pendingOf([run.id]);
		await untilStatus(paired.device, run.id, "finished");
		await waitFor(async () => (await commandOnA(command?.id as string)).done, {
			label: "the Command done on A",
		});
		await waitFor(() => reported.length === 2, { label: "both reports" });
		await waitFor(() => applied.size === 0, { label: "nothing held" });
		expect(applies).toBe(1);
		expect(reported).toEqual([null, null]);
		expect(await commandOnA(command?.id as string)).toEqual({
			done: true,
			error: null,
		});
	});

	test("B refuses a Command from a role that does not allow it, and A records why; a Command for a run B does not have yet waits for it", async () => {
		const run = await walkOnB(gateFlow);
		online();
		await untilStatus(paired.host, run.id, "waiting");
		const document = await paired.documents.open(a.spaceId);
		document.doc.transact(() => {
			document.members.set("viewer", { name: "Viewer", role: "viewer" });
		});
		const gate = (
			await paired.host.space(a.spaceId, NIGHT_SHIFT).listGates()
		)[0];
		const { commands } = paired.host.exchange;
		const elsewhere = await commands.enqueue({
			kind: "signal.send",
			payload: { name: "go" },
			spaceId: a.spaceId,
			runId: "run-elsewhere",
			walkerId: b.deviceId,
			personId: paired.personId,
		});
		const viewer = await commands.enqueue({
			kind: "gate.resolve",
			payload: { stepId: gate?.stepId as string, choice: "approve" },
			spaceId: a.spaceId,
			runId: run.id,
			walkerId: b.deviceId,
			personId: "viewer",
		});

		await waitFor(async () => (await commandOnA(viewer.id)).done, {
			label: "the viewer's Command done",
		});
		expect(await commandOnA(viewer.id)).toEqual({
			done: true,
			error: "The person who asked may not do this in this Space.",
		});
		expect(await statusOn(paired.device, run.id)).toBe("waiting");
		await Bun.sleep(1_500);
		expect(await commandOnA(elsewhere.id)).toEqual({
			done: false,
			error: null,
		});
	});

	test("B refuses an answer from the lock screen that skipped the rule, to a Gate not marked for it, and A records why", async () => {
		const run = await walkOnB(gateFlow);
		online();
		await untilStatus(paired.host, run.id, "waiting");
		const gate = (
			await paired.host.space(a.spaceId, NIGHT_SHIFT).listGates()
		)[0];
		const command = await paired.host.exchange.commands.enqueue({
			kind: "gate.resolve",
			payload: {
				stepId: gate?.stepId as string,
				choice: "approve",
				via: "lock_screen",
			},
			spaceId: a.spaceId,
			runId: run.id,
			walkerId: b.deviceId,
			personId: paired.personId,
		});

		await waitFor(async () => (await commandOnA(command.id)).done, {
			label: "the lock-screen Command done",
		});
		expect(await commandOnA(command.id)).toEqual({
			done: true,
			error: "Open this Gate in Night Shift to answer it.",
		});
		expect(await statusOn(paired.device, run.id)).toBe("waiting");
	});

	test("a Command applied before a restart is not applied again: its id is in the event it wrote", async () => {
		const run = await walkOnB(gateFlow);
		const client = paired.memory.client(paired.key);
		const lost = withSync(client, {
			commandDone: async () => {
				throw new TypeError("The network connection was lost.");
			},
		});
		const first = online(lost);
		await untilStatus(paired.host, run.id, "waiting");
		const gate = (
			await paired.host.space(a.spaceId, NIGHT_SHIFT).listGates()
		)[0];
		await paired.host
			.space(a.spaceId, { personId: paired.personId, door: "session" })
			.act(run.id, {
				kind: "answer",
				stepId: gate?.stepId as string,
				choice: "approve",
			});
		const [command] = await paired.host.exchange.commands.pendingOf([run.id]);
		await untilStatus(paired.device, run.id, "finished");
		await first.stop();
		await paired.device.dispose();
		const answers = async () =>
			(await b.db.select().from(event).where(eq(event.runId, run.id)))
				.filter((e) => e.type === "StepEnded")
				.map((e) => JSON.parse(e.payload))
				.filter((p) => p.outcome === "approve");
		expect(await answers()).toEqual([
			expect.objectContaining({ commandId: command?.id }),
		]);

		let applies = 0;
		const fresh = createTestPeerEngine(
			withPeers({
				db: b.db,
				harnesses: { "claude-code": agent },
				deviceId: b.deviceId,
				dataDir: b.dataDir,
				scheduler: false,
				spaceDocuments: paired.documents,
			}),
			{
				runLog: testRunLog(b.db, {
					walkerId: b.deviceId,
					dataDir: b.dataDir,
				}),
			},
		);
		const counting: PeerEngine = {
			...fresh,
			space(spaceId, actor) {
				applies++;
				return fresh.space(spaceId, actor);
			},
		};
		online(client, deviceExchange(counting));
		await waitFor(async () => (await commandOnA(command?.id as string)).done, {
			label: "the Command done on A",
		});
		expect(await commandOnA(command?.id as string)).toEqual({
			done: true,
			error: null,
		});
		expect(applies).toBe(0);
		expect(await answers()).toHaveLength(1);
		await fresh.dispose();
	});

	test("a Command does not wait behind rows: it comes on its own stream", async () => {
		const run = await walkOnB(gateFlow);
		const client = paired.memory.client(paired.key);
		online(
			withSync(client, {
				stream: (async (_input, options) =>
					(async function* () {
						await new Promise<void>((resolve) =>
							options?.signal?.addEventListener("abort", () => resolve()),
						);
					})()) as HostClient["sync"]["stream"],
			}),
		);
		await untilStatus(paired.host, run.id, "waiting");
		const gate = (
			await paired.host.space(a.spaceId, NIGHT_SHIFT).listGates()
		)[0];
		await paired.host
			.space(a.spaceId, { personId: paired.personId, door: "session" })
			.act(run.id, {
				kind: "answer",
				stepId: gate?.stepId as string,
				choice: "approve",
			});
		await untilStatus(paired.device, run.id, "finished");
		await untilStatus(paired.host, run.id, "finished");
	});

	test("a Command for a run still on its way here holds up no other run's Command, and is applied once that run arrived", async () => {
		const run = await walkOnB(gateFlow);
		let arrived = false;
		const applied: string[] = [];
		const arriving: PeerEngine = {
			...paired.device,
			exchange: {
				...paired.device.exchange,
				async apply(command, engine) {
					if (command.runId !== "run-arriving") {
						return paired.device.exchange.apply(command, engine);
					}
					if (!arrived) {
						throw new Error("The run is still on its way to this device.");
					}
					applied.push(command.id);
					return null;
				},
			},
		};
		online(paired.memory.client(paired.key), deviceExchange(arriving));
		await untilStatus(paired.host, run.id, "waiting");
		const { commands } = paired.host.exchange;
		const early = await commands.enqueue({
			kind: "signal.send",
			payload: { name: "go" },
			spaceId: a.spaceId,
			runId: "run-arriving",
			walkerId: b.deviceId,
			personId: paired.personId,
		});
		await Bun.sleep(5);
		const gate = (
			await paired.host.space(a.spaceId, NIGHT_SHIFT).listGates()
		)[0];
		await paired.host
			.space(a.spaceId, { personId: paired.personId, door: "session" })
			.act(run.id, {
				kind: "answer",
				stepId: gate?.stepId as string,
				choice: "approve",
			});
		const [answer] = await commands.pendingOf([run.id]);

		await untilStatus(paired.device, run.id, "finished");
		await waitFor(async () => (await commandOnA(answer?.id as string)).done, {
			label: "the answer done on A",
		});
		expect(await commandOnA(early.id)).toEqual({ done: false, error: null });

		arrived = true;
		await waitFor(async () => (await commandOnA(early.id)).done, {
			label: "the arriving run's Command done on A",
			timeoutMs: 15_000,
		});
		expect(await commandOnA(early.id)).toEqual({ done: true, error: null });
		expect(applied).toEqual([early.id]);
	});

	test("a Command whose run arrives goes as soon as a row lands here, not after the link's backoff", async () => {
		let arrived = false;
		const applied: string[] = [];
		const arriving: PeerEngine = {
			...paired.device,
			exchange: {
				...paired.device.exchange,
				async apply(command, engine) {
					if (command.runId !== "run-arriving") {
						return paired.device.exchange.apply(command, engine);
					}
					if (!arrived) {
						throw new Error("The run is still on its way to this device.");
					}
					applied.push(command.id);
					return null;
				},
			},
		};
		const slow = createDeviceExchange({
			engine: arriving,
			hostId: paired.hostId,
			selfId: b.deviceId,
			idleMs: 60_000,
		});
		online(paired.memory.client(paired.key), slow, {
			firstMs: 60_000,
			maxMs: 60_000,
		});
		const early = await paired.host.exchange.commands.enqueue({
			kind: "signal.send",
			payload: { name: "go" },
			spaceId: a.spaceId,
			runId: "run-arriving",
			walkerId: b.deviceId,
			personId: paired.personId,
		});
		await Bun.sleep(500);
		expect(await commandOnA(early.id)).toEqual({ done: false, error: null });

		arrived = true;
		await walkOnB(quickFlow);
		await waitFor(async () => (await commandOnA(early.id)).done, {
			label: "the arriving run's Command done on A",
			timeoutMs: 10_000,
		});
		expect(applied).toEqual([early.id]);
	});

	test("an answer C sends shows on C as on its way at once, and stays so until B applies it", async () => {
		const late = Promise.withResolvers<void>();
		const { run, desktop, onC, changes, release } = await desktopBesideB(
			(client) =>
				withSync(client, {
					pending: (async (input, options) => {
						const sets = await client.sync.pending(input, options);
						return (async function* () {
							let first = true;
							for await (const set of sets) {
								if (!first) await late.promise;
								first = false;
								yield set;
							}
						})();
					}) as HostClient["sync"]["pending"],
				}),
		);
		const [gate] = await onC.listGates();
		expect(gate).toMatchObject({ runId: run.id, answerPending: false });

		await onC.act(run.id, {
			kind: "answer",
			stepId: gate?.stepId as string,
			choice: "approve",
		});
		expect((await onC.listGates())[0]?.answerPending).toBe(true);
		expect(changes).toContainEqual({ spaceId: a.spaceId, runId: run.id });

		late.resolve();
		const [kept] = await paired.host.exchange.commands.pendingOf([run.id]);
		await waitFor(
			() =>
				desktop.engine.exchange.pendingOnHosts.of([run.id]).get(run.id)?.[0]
					?.id === kept?.id,
			{ label: "A's set on C" },
		);
		await Bun.sleep(1_000);
		expect((await onC.listGates())[0]?.answerPending).toBe(true);
		expect(
			desktop.engine.exchange.pendingOnHosts
				.of([run.id])
				.get(run.id)
				?.map((c) => c.kind),
		).toEqual(["gate.resolve"]);

		release();
		await untilStatus(desktop.engine, run.id, "finished");
		await waitFor(
			() => desktop.engine.exchange.pendingOnHosts.of([run.id]).size === 0,
			{ label: "the answer gone from C's set" },
		);
		expect(await onC.listGates()).toEqual([]);
	});

	test("an answer kept on the Host, as from the phone, reaches C as on its way, and C refuses a second one", async () => {
		const { run, desktop, onC, changes, release } = await desktopBesideB();
		const [gate] = await onC.listGates();
		await paired.host
			.space(a.spaceId, { personId: paired.personId, door: "session" })
			.act(run.id, {
				kind: "answer",
				stepId: gate?.stepId as string,
				choice: "approve",
			});
		await waitFor(
			async () => (await onC.listGates())[0]?.answerPending === true,
			{ label: "the answer on its way on C" },
		);
		expect(changes).toContainEqual({ spaceId: a.spaceId, runId: run.id });
		await expect(
			onC.act(run.id, {
				kind: "answer",
				stepId: gate?.stepId as string,
				choice: "reject",
			}),
		).rejects.toThrow(
			"An answer to this Gate is already on its way to the device that runs it.",
		);
		expect(
			await paired.host.exchange.commands.pendingOf([run.id]),
		).toHaveLength(1);

		changes.length = 0;
		release();
		await untilStatus(paired.device, run.id, "finished");
		await waitFor(() => changes.some((change) => change.runId === run.id), {
			label: "the tell that the answer is done",
		});
		await untilStatus(desktop.engine, run.id, "finished");
		expect(await onC.listGates()).toEqual([]);
	});

	test("B keeps walking while A is away, and A catches up from the cursor when the link is back", async () => {
		const before = await walkOnB(quickFlow);
		const period = online();
		await untilStatus(paired.host, before.id, "finished");
		await waitFor(
			async () =>
				(await eventsOf(a, before.id)).length ===
				(await eventsOf(b, before.id)).length,
		);
		paired.memory.down();
		await waitFor(() => status(period) === "offline", {
			label: "the link offline",
		});

		const away = await paired.device
			.space(a.spaceId, NIGHT_SHIFT)
			.startRun({ projectId, flow: quickFlow });
		await untilStatus(paired.device, away.id, "finished");
		expect(await statusOn(paired.host, away.id)).toBeNull();

		paired.memory.up();
		await untilStatus(paired.host, away.id, "finished");
		await waitFor(
			async () =>
				(await eventsOf(a, away.id)).length ===
				(await eventsOf(b, away.id)).length,
		);
		for (const id of [before.id, away.id]) {
			expect(await eventsOf(a, id)).toEqual(await eventsOf(b, id));
		}
	});

	test("B's run stays unsent on B, so the history cleanup keeps it, until A has all of it", async () => {
		const run = await walkOnB(quickFlow);
		await untilStatus(paired.device, run.id, "finished");
		expect(await paired.device.exchange.unsent([run.id])).toEqual(
			new Set([run.id]),
		);
		expect(await paired.host.exchange.unsent([run.id])).toEqual(new Set());

		online();
		await waitFor(
			async () => (await paired.device.exchange.unsent([run.id])).size === 0,
			{ label: "the run on A" },
		);
		expect(await eventsOf(a, run.id)).toEqual(await eventsOf(b, run.id));
	});

	test("a kept value B's walk saved is A's too: the next run A walks starts from it", async () => {
		const counting = {
			...quickFlow,
			variables: [
				{ name: "runs", type: "number", initial: "0", keep: "project" },
			],
			nodes: [
				{
					...quickFlow.nodes[0],
					set: [{ variable: "runs", expression: "vars.runs + 1" }],
				},
			],
		} as Flow;
		await paired.projectOnDevice(projectId, { clone: true });
		await seedFlows(paired.device.space(a.spaceId, NIGHT_SHIFT), projectId, {
			count: counting,
		});
		online();
		const run = await paired.device
			.space(a.spaceId, NIGHT_SHIFT)
			.startRun({ projectId, flowName: "count" });
		await untilStatus(paired.host, run.id, "finished");
		expect(
			await paired.host
				.space(a.spaceId, NIGHT_SHIFT)
				.listKeptValues(projectId, "count"),
		).toEqual([
			{ name: "runs", value: 1, runId: run.id, updatedAt: expect.any(Number) },
		]);
	});

	test("a key A no longer knows ends the link: revoked, and nothing more goes to A", async () => {
		let removed = false;
		const period = online(
			paired.memory.client(() => (removed ? null : paired.key)),
		);
		const before = await walkOnB(quickFlow);
		await untilStatus(paired.host, before.id, "finished");

		removed = true;
		await waitFor(() => status(period) === "revoked", { label: "revoked" });
		const after = await paired.device
			.space(a.spaceId, NIGHT_SHIFT)
			.startRun({ projectId, flow: quickFlow });
		await untilStatus(paired.device, after.id, "finished");
		await Bun.sleep(100);
		expect(await statusOn(paired.host, after.id)).toBeNull();
	});

	test("a Space B's owner is not a Member of never reaches B", async () => {
		const now = timeNow();
		await a.db.insert(user).values({
			id: "stranger",
			name: "Stranger",
			email: "stranger@example.invalid",
		});
		await a.db.insert(organization).values({
			id: "space-private",
			name: "Private",
			slug: "space-private",
			createdAt: asDate(now),
			personal: false,
		});
		await a.db.insert(member).values({
			id: "m-stranger",
			organizationId: "space-private",
			userId: "stranger",
			role: "owner",
			createdAt: asDate(now),
		});
		await a.db.insert(project).values({
			id: "project-private",
			spaceId: "space-private",
			name: "Private",
		});
		await insertRunRows(a.db, {
			id: "run-private",
			spaceId: "space-private",
			projectId: "project-private",
			flow: "{}",
			bodyFlows: "{}",
			title: "Private run",
			worktreePath: "/nowhere",
			branch: "nightshift/private",
			baseRef: "main",
			walkerId: a.deviceId,
			deviceId: a.deviceId,
			deviceNames: JSON.stringify({ [a.deviceId]: "Mac" }),
		});
		await a.db.insert(event).values({
			spaceId: "space-private",
			runId: "run-private",
			type: "RunStarted",
			payload: "{}",
			walkerId: a.deviceId,
			walkerSeq: 1_000_000,
		});
		await paired.projectOnDevice(projectId);
		const shared = await paired.host
			.space(a.spaceId, NIGHT_SHIFT)
			.startRun({ projectId, flow: gateFlow });

		online();
		await untilStatus(paired.device, shared.id, "waiting");
		const leaked = await b.db
			.select()
			.from(runTable)
			.where(eq(runTable.spaceId, "space-private"));
		expect(leaked).toEqual([]);
		expect(
			Object.keys(await paired.device.exchange.cursorsWith(paired.hostId)),
		).not.toContain("space-private");
		expect(
			await paired.memory.client(paired.key).archive.get({
				ref: {
					kind: "checkpoint",
					spaceId: "space-private",
					runId: "run-private",
				},
			}),
		).toBeNull();
	});
});

const longGateFlow = {
	...gateFlow,
	nodes: [
		...gateFlow.nodes,
		...[1, 2, 3].map((n) => ({
			id: `after${n}`,
			type: "command",
			position: { x: 0, y: 0 },
			command: `echo after ${n}`,
			stdout: "text",
		})),
	],
	edges: [
		...gateFlow.edges,
		{ id: "e2", from: "ship", outcome: "approve", to: "after1" },
		{ id: "e3", from: "after1", outcome: "pass", to: "after2" },
		{ id: "e4", from: "after2", outcome: "pass", to: "after3" },
	],
} as Flow;

async function rowsOf(sandbox: Sandbox, runId: string) {
	const events = await sandbox.db
		.select()
		.from(event)
		.where(eq(event.runId, runId));
	return {
		runs: await sandbox.db
			.select()
			.from(runTable)
			.where(eq(runTable.id, runId)),
		steps: (
			await sandbox.db
				.select()
				.from(stepTable)
				.where(eq(stepTable.runId, runId))
		).sort((x, y) => x.id.localeCompare(y.id)),
		sessions: await sandbox.db
			.select()
			.from(agentSession)
			.where(eq(agentSession.runId, runId)),
		events: events
			.map(({ seq: _seq, ...e }) => e)
			.sort((x, y) => x.walkerSeq - y.walkerSeq),
	};
}

async function sameRowsOn(from: Sandbox, to: Sandbox, runId: string) {
	await waitFor(
		async () =>
			(await rowsOf(to, runId)).events.length ===
			(await rowsOf(from, runId)).events.length,
		{ label: "all events on the receiver" },
	);
	expect(await rowsOf(to, runId)).toEqual(await rowsOf(from, runId));
}

function timesSent(bodies: RunRows[][], runId: string) {
	return bodies.map((stream) => ({
		run: stream.flatMap((b) => b.runs).filter((r) => r.id === runId).length,
		steps: stream.flatMap((b) => b.steps).filter((s) => s.runId === runId),
	}));
}

async function answerOnA(runId: string) {
	const [gate] = await paired.host.space(a.spaceId, NIGHT_SHIFT).listGates();
	await paired.host
		.space(a.spaceId, { personId: paired.personId, door: "session" })
		.act(runId, {
			kind: "answer",
			stepId: gate?.stepId as string,
			choice: "approve",
		});
}

function pushesInto(bodies: RunRows[][], failAfter?: number) {
	const client = paired.memory.client(paired.key);
	let failed = failAfter === undefined;
	return withSync(client, {
		push: (async (rows: RunRows, options: never) => {
			const stream = bodies.at(-1) as RunRows[];
			if (!failed && stream.length === failAfter) {
				failed = true;
				bodies.push([]);
				throw new Error("The link dropped.");
			}
			const answer = await client.sync.push(rows, options);
			stream.push(rows);
			return answer;
		}) as HostClient["sync"]["push"],
	});
}

function streamsInto(
	bodies: RunRows[][],
	key = paired.key,
	failAfter?: number,
) {
	const client = paired.memory.client(key);
	let failed = failAfter === undefined;
	return withSync(client, {
		stream: (async (input: never, options: never) => {
			const batches = await client.sync.stream(input, options);
			const stream: RunRows[] = [];
			bodies.push(stream);
			const failing = !failed;
			return (async function* () {
				for await (const batch of batches) {
					if (failing && !failed && stream.length === failAfter) {
						failed = true;
						throw new Error("The link dropped.");
					}
					if (batch.rows.events.length > 0) stream.push(batch.rows);
					yield batch;
				}
			})();
		}) as never,
	});
}

describe("each run, step and session row goes once per stream", () => {
	test("B pushes a run's rows to A once, and A has the same rows as B", async () => {
		const bodies: RunRows[][] = [[]];
		online(pushesInto(bodies));
		const run = await walkOnB(longGateFlow);
		await untilStatus(paired.host, run.id, "waiting");
		await answerOnA(run.id);
		await untilStatus(paired.host, run.id, "finished");
		await sameRowsOn(b, a, run.id);

		const [sent] = timesSent(bodies, run.id);
		expect(bodies[0]?.length).toBeGreaterThan(1);
		expect(sent?.run).toBe(1);
		const steps = (await rowsOf(b, run.id)).steps.map((s) => s.id);
		expect(sent?.steps.map((s) => s.id).sort()).toEqual(steps);
	});

	test("after a push fails, the next stream sends the run's row again, and A still has every row", async () => {
		const bodies: RunRows[][] = [[]];
		online(pushesInto(bodies, 1));
		const run = await walkOnB(longGateFlow);
		await untilStatus(paired.host, run.id, "waiting");
		await answerOnA(run.id);
		await untilStatus(paired.host, run.id, "finished");
		await sameRowsOn(b, a, run.id);

		expect(bodies.length).toBe(2);
		expect(timesSent(bodies, run.id).map((s) => s.run)).toEqual([1, 1]);
	});

	test("A streams a run's rows to B once, and B has the same rows as A", async () => {
		await paired.projectOnDevice(projectId);
		const bodies: RunRows[][] = [];
		online(streamsInto(bodies));
		const run = await paired.host
			.space(a.spaceId, NIGHT_SHIFT)
			.startRun({ projectId, flow: longGateFlow });
		await untilStatus(paired.device, run.id, "waiting");
		await answerOnA(run.id);
		await untilStatus(paired.device, run.id, "finished");
		await sameRowsOn(a, b, run.id);

		const sent = timesSent(bodies, run.id).filter((s) => s.run > 0);
		expect(sent.length).toBe(1);
		expect(sent[0]?.run).toBe(1);
		const steps = (await rowsOf(a, run.id)).steps.map((s) => s.id);
		expect(sent[0]?.steps.map((s) => s.id).sort()).toEqual(steps);
	});

	test("after the stream drops, the new stream sends the run's row again, and B still has every row", async () => {
		await paired.projectOnDevice(projectId);
		const bodies: RunRows[][] = [];
		online(streamsInto(bodies, paired.key, 1));
		const run = await paired.host
			.space(a.spaceId, NIGHT_SHIFT)
			.startRun({ projectId, flow: longGateFlow });
		await untilStatus(paired.device, run.id, "waiting");
		await answerOnA(run.id);
		await untilStatus(paired.device, run.id, "finished");
		await sameRowsOn(a, b, run.id);

		const sent = timesSent(bodies, run.id).filter((s) => s.run > 0);
		expect(sent.map((s) => s.run)).toEqual([1, 1]);
	});

	test("a Device that joins while the run waits gets every row of it", async () => {
		await paired.projectOnDevice(projectId);
		online();
		const run = await paired.host
			.space(a.spaceId, NIGHT_SHIFT)
			.startRun({ projectId, flow: longGateFlow });
		await untilStatus(paired.device, run.id, "waiting");

		const c = await createSandbox();
		others.push(c);
		const desktop = await paired.pair(c, "C");
		await joinSpace(c.db, a.spaceId, paired.personId, "owner");
		await desktop.projectOnDevice(projectId);
		const bodies: RunRows[][] = [];
		online(
			streamsInto(bodies, desktop.key),
			deviceExchange(desktop.engine, c.deviceId),
		);
		await untilStatus(desktop.engine, run.id, "waiting");
		await answerOnA(run.id);
		await untilStatus(desktop.engine, run.id, "finished");
		await sameRowsOn(a, c, run.id);
		expect(timesSent(bodies, run.id).map((s) => s.run)).toEqual([1]);
	});
});

describe("live transcripts over the exchange", () => {
	test("A shows the running step B walks, and B stops sending when nobody watches", async () => {
		const marker = join(b.dataDir, "go");
		const run = await walkOnB(slowFlow(marker));
		const client = paired.memory.client(paired.key);
		let tails = 0;
		online({
			...client,
			archive: {
				...client.archive,
				tail: (input, options) => {
					tails++;
					return client.archive.tail(input, options);
				},
			},
		});
		await waitFor(
			async () =>
				(
					await paired.host
						.space(a.spaceId, NIGHT_SHIFT)
						.getRun(run.id)
						.catch(() => null)
				)?.steps[0]?.endedAt === null,
			{ label: "the running step on A" },
		);
		expect(tails).toBe(0);

		const watching = watch(paired.host, run.id);
		await waitFor(() => watching.lines().includes("first"), {
			label: "the first line on A",
		});
		expect(
			(await paired.host.space(a.spaceId, NIGHT_SHIFT).getRun(run.id)).steps[0]
				?.endedAt,
		).toBeNull();

		await Bun.write(marker, "");
		await waitFor(() => watching.lines().includes("second"), {
			label: "the second line on A",
		});
		expect(watching.lines()).toEqual(["first", "second"]);
		await watching.stop();
		await waitFor(
			() => paired.host.exchange.feeds.wanted(b.deviceId).length === 0,
		);
		expect(tails).toBeGreaterThan(0);
		await untilStatus(paired.device, run.id, "finished");
	});

	test("B shows the running step A walks, and resumes from its cursor with nothing twice", async () => {
		const marker = join(a.dataDir, "go");
		await paired.projectOnDevice(projectId);
		const run = await paired.host
			.space(a.spaceId, NIGHT_SHIFT)
			.startRun({ projectId, flow: slowFlow(marker) });
		online();
		await waitFor(
			async () =>
				(
					await paired.device
						.space(a.spaceId, NIGHT_SHIFT)
						.getRun(run.id)
						.catch(() => null)
				)?.steps[0]?.endedAt === null,
			{ label: "the running step on B" },
		);

		const first = watch(paired.device, run.id);
		await waitFor(() => first.lines().includes("first"), {
			label: "the first line on B",
		});
		expect(
			(await paired.host.space(a.spaceId, NIGHT_SHIFT).getRun(run.id)).steps[0]
				?.endedAt,
		).toBeNull();
		await first.stop();

		const again = watch(paired.device, run.id, first.seqs().at(-1));
		await Bun.write(marker, "");
		await waitFor(() => again.lines().includes("second"), {
			label: "the second line on B",
		});
		expect(again.lines()).toEqual(["second"]);
		const seen = [...first.seqs(), ...again.seqs()];
		expect(new Set(seen).size).toBe(seen.length);
		await again.stop();
		await untilStatus(paired.host, run.id, "finished");
	});

	test("B shows a step A reopened whole, not the copy it kept of the step's first end", async () => {
		await paired.projectOnDevice(projectId);
		const onA = paired.host.space(a.spaceId, {
			personId: paired.personId,
			door: "session",
		});
		const run = await onA.startRun({ projectId, flow: agentFlow });
		const step = await waitFor(
			async () => (await onA.getRun(run.id)).steps[0]?.id,
			{ label: "the step on A" },
		);
		const onDisk = join(a.dataDir, "transcripts", run.id, `${step}.ndjson`);
		await waitFor(
			async () =>
				(
					await Bun.file(onDisk)
						.text()
						.catch(() => "")
				).includes("first part"),
			{ label: "the first part on A" },
		);
		await onA.act(run.id, { kind: "stop" });
		await untilStatus(paired.host, run.id, "stopped");
		online();
		await untilStatus(paired.device, run.id, "stopped");

		const first = watchItems(paired.device, run.id);
		await waitFor(() => textOf(first.items, step).includes("first part"), {
			label: "the step on B",
		});
		await first.stop();
		const ref = {
			kind: "transcript" as const,
			spaceId: a.spaceId,
			runId: run.id,
			stepId: step,
		};
		expect(await paired.device.exchange.archive.read(ref)).not.toBeNull();

		await onA.act(run.id, { kind: "resume" });
		await untilStatus(paired.host, run.id, "finished");
		await untilStatus(paired.device, run.id, "finished");
		expect((await onA.getRun(run.id)).steps.map((s) => s.id)).toEqual([step]);

		const again = watchItems(paired.device, run.id);
		await waitFor(() => textOf(again.items, step).includes("second part"), {
			label: "the reopened step on B",
			timeoutMs: 3_000,
		}).catch(() => {});
		await again.stop();
		expect(textOf(again.items, step)).toContain("second part");
	});

	test("C, a third Replica, reads a step B reopened between B's rows and B's copy, and shows its second end", async () => {
		const c = await createSandbox();
		others.push(c);
		const viewer = await paired.pair(c, "C");
		await joinSpace(c.db, a.spaceId, paired.personId, "owner");
		await viewer.projectOnDevice(projectId);

		let held = false;
		let release = () => {};
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		const client = paired.memory.client(paired.key);
		online({
			...client,
			archive: {
				...client.archive,
				put: (async (input, options) => {
					if (held && input.ref.kind === "transcript") await gate;
					return client.archive.put(input, options);
				}) as HostClient["archive"]["put"],
			},
		});
		const run = await walkOnB(agentFlow);
		const onB = paired.device.space(a.spaceId, {
			personId: paired.personId,
			door: "session",
		});
		const step = await waitFor(
			async () => (await onB.getRun(run.id)).steps[0]?.id,
			{ label: "the step on B" },
		);
		const ref = {
			kind: "transcript" as const,
			spaceId: a.spaceId,
			runId: run.id,
			stepId: step,
		};
		const onDisk = join(b.dataDir, "transcripts", run.id, `${step}.ndjson`);
		await waitFor(
			async () =>
				(
					await Bun.file(onDisk)
						.text()
						.catch(() => "")
				).includes("first part"),
			{ label: "the first part on B" },
		);
		await onB.act(run.id, { kind: "stop" });
		await untilStatus(paired.host, run.id, "stopped");
		await waitFor(
			async () =>
				(
					await paired.hostExchange.archiveGet(await paired.caller(), { ref })
				)?.includes("first part"),
			{ label: "the copy of the first end on A" },
		);

		held = true;
		await onB.act(run.id, { kind: "resume" });
		const endedAgain = (engine: PeerEngine) =>
			waitFor(
				async () => {
					const steps = await engine
						.space(a.spaceId, NIGHT_SHIFT)
						.getRun(run.id)
						.then((r) => r.steps)
						.catch(() => []);
					return steps[0]?.endedAt != null && steps[0].sessions.length === 2;
				},
				{ label: "the second end of the step" },
			);
		await endedAgain(paired.host);
		online(
			paired.memory.client(viewer.key),
			deviceExchange(viewer.engine, c.deviceId),
		);
		await endedAgain(viewer.engine);

		const between = watchItems(viewer.engine, run.id);
		await waitFor(() => textOf(between.items, step).includes("second part"), {
			label: "the second end on C, before the copy",
			timeoutMs: 3_000,
		}).catch(() => {});
		await between.stop();
		expect(await viewer.engine.exchange.archive.read(ref)).toBeNull();

		release();
		await waitFor(
			async () =>
				(
					await paired.hostExchange.archiveGet(await paired.caller(), { ref })
				)?.includes("second part"),
			{ label: "the copy of the second end on A" },
		);
		const after = watchItems(viewer.engine, run.id);
		await waitFor(() => textOf(after.items, step).includes("second part"), {
			label: "the second end on C",
			timeoutMs: 3_000,
		}).catch(() => {});
		await after.stop();

		expect(textOf(between.items, step)).toContain("second part");
		expect(textOf(after.items, step)).toContain("second part");
	}, 20_000);

	test("B puts a run's walk state in A's archive only when it changed", async () => {
		const run = await walkOnB(forEachFlow(), { say: sayFlow });
		await untilStatus(paired.device, run.id, "finished");
		const client = paired.memory.client(paired.key);
		const puts: string[] = [];
		const small = createDeviceExchange({
			engine: paired.device,
			hostId: paired.hostId,
			selfId: b.deviceId,
			idleMs: 1_000,
			batchRows: 5,
		});
		online(
			{
				...client,
				archive: {
					...client.archive,
					put: (async (input, options) => {
						if (input.ref.kind === "checkpoint") puts.push(input.content);
						return client.archive.put(input, options);
					}) as HostClient["archive"]["put"],
				},
			},
			small,
		);
		await untilStatus(paired.host, run.id, "finished");
		const checkpoint = {
			kind: "checkpoint" as const,
			spaceId: a.spaceId,
			runId: run.id,
		};
		await waitFor(
			async () =>
				(await paired.host.exchange.archive.read(checkpoint)) !== null,
			{ label: "the walk state in A's archive" },
		);
		expect(puts).toHaveLength(1);
		expect(await paired.host.exchange.archive.read(checkpoint)).toBe(
			puts[0] ?? "",
		);
	});

	test("a Gate after a step reaches A while the step's files are on their way, and B's cursor waits for the files", async () => {
		const client = paired.memory.client(paired.key);
		const held = Promise.withResolvers<void>();
		let failed = false;
		online({
			...client,
			archive: {
				...client.archive,
				put: (async (input, options) => {
					await held.promise;
					if (!failed) {
						failed = true;
						throw new Error("The link dropped.");
					}
					return client.archive.put(input, options);
				}) as HostClient["archive"]["put"],
			},
		});
		const run = await walkOnB(gateFlow);
		await untilStatus(paired.host, run.id, "waiting");
		const [step] = (
			await paired.device.space(a.spaceId, NIGHT_SHIFT).getRun(run.id)
		).steps;
		const transcript = {
			kind: "transcript" as const,
			spaceId: a.spaceId,
			runId: run.id,
			stepId: step?.id as string,
		};
		const pushed = () =>
			paired.device.exchange.pushed(paired.hostId, [a.spaceId], b.deviceId);
		expect(await paired.host.exchange.archive.read(transcript)).toBeNull();
		expect(await pushed()).toBe(false);

		held.resolve();
		await waitFor(
			async () =>
				(await paired.host.exchange.archive.read(transcript)) !== null,
			{ label: "the step's transcript in A's archive" },
		);
		await waitFor(pushed, { label: "B's cursor past the Gate" });
		await sameRowsOn(b, a, run.id);
	});

	test("A shows each item's output of a For Each B walked, in seq order, from its archive", async () => {
		const run = await walkOnB(forEachFlow(), { say: sayFlow });
		await untilStatus(paired.device, run.id, "finished");
		online();
		await untilStatus(paired.host, run.id, "finished");
		const steps = (
			await paired.host.space(a.spaceId, NIGHT_SHIFT).getRun(run.id)
		).steps;
		await waitFor(
			async () => {
				for (const s of steps) {
					const ref = {
						kind: "transcript" as const,
						spaceId: a.spaceId,
						runId: run.id,
						stepId: s.id,
					};
					if ((await paired.host.exchange.archive.read(ref)) === null) {
						return false;
					}
				}
				return true;
			},
			{ label: "B's transcripts in A's archive" },
		);

		const watching = watch(paired.host, run.id);
		await waitFor(() => watching.lines().length >= 3, {
			label: "the items' output on A",
			timeoutMs: 2_000,
		}).catch(() => {});
		await watching.stop();
		expect(watching.lines()).toEqual(["item 1", "item 2", "item 3"]);
		const seqs = watching.seqs();
		expect(seqs).toEqual(seqs.map((_, i) => i + 1));
	});
});
