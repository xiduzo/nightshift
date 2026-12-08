import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { createSandbox, type Sandbox } from "@nightshift/engine/testing";
import { now } from "@nightshift/time";
import { ORPCError } from "@orpc/server";
import type { RunCommand, RunRows } from "../contract";
import { inMemoryHostClient } from "./in-memory-host";
import { type PairedReplicas, pairedReplicas } from "./paired";

const EMPTY_FLOW = {
	hash: createHash("sha3-256").update("{}").digest("hex"),
	json: "{}",
};

let a: Sandbox;
let b: Sandbox;
let paired: PairedReplicas;
beforeEach(async () => {
	[a, b] = await Promise.all([createSandbox(), createSandbox()]);
	paired = await pairedReplicas(a, b);
});
afterEach(async () => {
	await Promise.all([a.cleanup(), b.cleanup()]);
});

async function errorOf(promise: Promise<unknown>): Promise<unknown> {
	return promise.then(
		() => {
			throw new Error("The call did not fail.");
		},
		(error: unknown) => error,
	);
}

async function codeOf(promise: Promise<unknown>): Promise<string> {
	const error = await errorOf(promise);
	expect(error).toBeInstanceOf(ORPCError);
	return (error as ORPCError<string, unknown>).code;
}

function rowsOf(walkerId: string, projectId = "project-none"): RunRows {
	return {
		runs: [
			{
				id: "run-pushed",
				spaceId: a.spaceId,
				projectId,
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
				startedBy: null,
				deviceId: walkerId,
				deviceNames: JSON.stringify({ [walkerId]: "Laptop" }),
				fallbacks: null,
				createdAt: now(),
			},
		],
		flows: [EMPTY_FLOW],
		spends: [],
		steps: [],
		sessions: [],
		events: [
			{
				spaceId: a.spaceId,
				runId: "run-pushed",
				stepId: null,
				sessionId: null,
				type: "RunStarted",
				payload: "{}",
				at: now(),
				walkerId,
				walkerSeq: 1,
			},
		],
	};
}

describe("a Host in memory", () => {
	test("refuses a key it does not know, and a key without the procedure's group", async () => {
		const { memory, key } = paired;
		let known: typeof key | null = key;
		const client = memory.client(() => known);
		expect(await client.link.hello()).toMatchObject({
			host: { id: paired.hostId },
			deviceId: b.deviceId,
		});

		known = null;
		expect(await codeOf(client.link.heartbeat())).toBe("UNAUTHORIZED");
		const archiveOnly = memory.client({
			...key,
			permissions: { archive: ["put", "get"] },
		});
		expect(await codeOf(archiveOnly.sync.stream({ cursors: {} }))).toBe(
			"FORBIDDEN",
		);
		expect(
			await codeOf(archiveOnly.devices.reachable({ deviceId: a.deviceId })),
		).toBe("FORBIDDEN");
	});

	test("passes the exchange's refusals on, and a refusal as BAD_REQUEST with its words", async () => {
		const client = paired.memory.client(paired.key);
		expect(await codeOf(client.sync.push(rowsOf("someone-else")))).toBe(
			"FORBIDDEN",
		);
		expect(await codeOf(client.sync.push(rowsOf(b.deviceId)))).toBe("CONFLICT");
		const error = await errorOf(
			client.sync.command({
				runId: "run-none",
				kind: "signal.send",
				payload: { name: "go" },
			}),
		);
		expect(error).toBeInstanceOf(ORPCError);
		expect(error).toMatchObject({
			code: "BAD_REQUEST",
			message: "Night Shift cannot find this run.",
		});
		const invalid = { ...rowsOf(b.deviceId), events: "none" };
		expect(
			errorOf(client.sync.push(invalid as unknown as RunRows)),
		).resolves.toBeInstanceOf(Error);
	});

	test("down: calls fail as a fetch does and open streams end with an error; up: they work again", async () => {
		const { memory, key } = paired;
		const client = memory.client(key);
		const controller = new AbortController();
		const stream = await client.sync.stream(
			{ cursors: {} },
			{ signal: controller.signal },
		);
		const next = stream[Symbol.asyncIterator]().next();

		memory.down();
		expect(await errorOf(next)).toBeInstanceOf(TypeError);
		expect(await errorOf(client.link.heartbeat())).toBeInstanceOf(TypeError);

		memory.up();
		expect(await client.link.heartbeat()).toMatchObject({
			deviceId: b.deviceId,
		});
		const again = await client.sync.stream(
			{ cursors: {} },
			{ signal: controller.signal },
		);
		controller.abort();
		const seen: unknown[] = [];
		for await (const batch of again) seen.push(batch);
		expect(seen.length).toBeLessThanOrEqual(1);
	});

	test("checks every input as the API does: unknown keys go, transforms apply", async () => {
		const seen: { rows?: RunRows; command?: object; clone?: object } = {};
		let running: unknown;
		const client = inMemoryHostClient(
			{
				...paired.hostExchange,
				async push(_key, rows) {
					seen.rows = rows;
					return { events: 0 };
				},
				async command(_key, input) {
					seen.command = input;
				},
				async addClone(_key, input) {
					seen.clone = input;
				},
				work(_key, input) {
					running = input.running;
					return (async function* () {})();
				},
			},
			paired.key,
		);

		const rows = rowsOf(b.deviceId);
		const [run] = rows.runs;
		if (!run) throw new Error("No run.");
		await client.sync.push({
			...rows,
			runs: [{ ...run, newer: true } as unknown as typeof run],
		});
		expect(seen.rows?.runs).toEqual([run]);

		const command: RunCommand = {
			id: "command-1",
			spaceId: "another-space",
			runId: "run-1",
			walkerId: b.deviceId,
			personId: "someone-else",
			createdAt: 0,
			kind: "signal.send",
			payload: { name: "go" },
		};
		await client.sync.command(command);
		expect(seen.command).toEqual({
			runId: "run-1",
			kind: "signal.send",
			payload: { name: "go" },
		});

		await client.sync.addClone({
			spaceId: a.spaceId,
			projectId: "project-1",
			deviceName: "  B  ",
		});
		expect(seen.clone).toEqual({
			spaceId: a.spaceId,
			projectId: "project-1",
			deviceName: "B",
		});

		for await (const _ of await client.devices.work({ running: [] })) break;
		expect(running).toEqual([]);
	});

	test("refuses an input the API refuses", async () => {
		const client = paired.memory.client(paired.key);
		expect(
			await codeOf(
				client.sync.command({
					runId: "run-1",
					kind: "gate.resolve",
					payload: { stepId: "step-1", choice: "" },
				}),
			),
		).toBe("BAD_REQUEST");
		const entries = Array.from({ length: 1_001 }, (_, i) => ({
			seq: i + 1,
			stepId: "step-1",
			sessionId: null,
			at: 0,
			event: { type: "text", text: "." },
		}));
		expect(
			await codeOf(
				client.archive.tail({
					step: { spaceId: a.spaceId, runId: "run-1", stepId: "step-1" },
					entries: entries as never,
					ended: false,
				}),
			),
		).toBe("BAD_REQUEST");
	});

	test("gives the Host a copy of what the Device sends, and the Device a copy of the answer", async () => {
		const kept: RunRows[] = [];
		const answer = { events: 1 };
		const client = inMemoryHostClient(
			{
				...paired.hostExchange,
				async push(_key, rows) {
					kept.push(rows);
					return answer;
				},
			},
			paired.key,
		);
		const rows = rowsOf(b.deviceId);
		const got = await client.sync.push(rows);
		expect(got).toEqual(answer);
		expect(got).not.toBe(answer);
		expect(kept).toEqual([rows]);
		expect(kept[0]).not.toBe(rows);
	});
});
