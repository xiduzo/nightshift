import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { run } from "@nightshift/db/schema";
import { Refusal } from "@nightshift/refusal";
import { eq } from "drizzle-orm";
import type { HandOffFailure } from "../../log";
import {
	command,
	drive,
	edge,
	flowOf,
	payloads,
	placementOn,
	startRun,
} from "../../testing/graph";
import {
	createSandbox,
	type Sandbox,
	testDevice,
} from "../../testing/test-support";
import { inputOf } from "../runner/thread";

let sandbox: Sandbox;
beforeEach(async () => {
	sandbox = await createSandbox();
});
afterEach(async () => {
	await sandbox.cleanup();
});

async function handOff(fails: HandOffFailure) {
	const h = await startRun(
		sandbox,
		flowOf(
			[command("one", "true"), command("two", "true", { device: "b" })],
			[edge("e1", "one", "pass", "two")],
		),
	);
	const deviceNames = JSON.stringify({
		[sandbox.deviceId]: "Mac",
		b: "studio-b",
	});
	await sandbox.db.update(run).set({ deviceNames }).where(eq(run.id, h.runId));
	h.ctx.run = { ...h.ctx.run, deviceNames };
	const here = testDevice(h.local);
	const onB = { ...testDevice(h.local, "b"), name: "studio-b" };
	h.ctx.placement = placementOn((id) => ({
		...(id === "b" ? onB : here),
		handOff: async () => {
			if (fails === "send") {
				throw new Refusal("conflict", "The copy has changes.");
			}
			return { commit: "c0ffee", branch: "nightshift/test" };
		},
		receiveHandOff: async ({ branch }) => {
			if (fails === "receive") {
				throw new Refusal("unavailable", "The fetch failed.");
			}
			return { worktreePath: sandbox.repoPath, branch, baseRef: "main" };
		},
	}));
	await drive(h, { inputs: {} });
	return payloads(await h.events(), "StepEnded");
}

describe("a Hand-off that fails", () => {
	test("the work cannot be sent: the step ends error, and its end says so", async () => {
		const [one, two] = await handOff("send");
		expect(one?.handOffFailed).toBeUndefined();
		expect(two).toMatchObject({ outcome: "error", handOffFailed: "send" });
		expect(two?.error).toContain("cannot move to studio-b");
	});

	test("the step's Device cannot take the work: the step ends error, and its end says so", async () => {
		const [, two] = await handOff("receive");
		expect(two).toMatchObject({ outcome: "error", handOffFailed: "receive" });
		expect(two?.error).toContain("studio-b could not take the run's work");
	});
});

async function pushing(
	onB: readonly string[],
	pushFails: (push: number) => boolean,
) {
	const h = await startRun(
		sandbox,
		flowOf(
			[
				command("one", "true"),
				...onB.map((id) => command(id, "true", { device: "b" })),
			],
			onB.map((id) => edge(`to-${id}`, "one", "pass", id)),
		),
	);
	const here = testDevice(h.local);
	const there = { ...testDevice(h.local, "b"), name: "studio-b" };
	let pushes = 0;
	let busy = false;
	h.ctx.placement = placementOn((id) => ({
		...(id === "b" ? there : here),
		handOff: async () => {
			pushes += 1;
			const push = pushes;
			if (busy) throw new Error("failed to push some refs");
			busy = true;
			await Bun.sleep(20);
			busy = false;
			if (pushFails(push)) throw new Error("failed to push some refs");
			return { commit: "c0ffee", branch: "nightshift/test" };
		},
		receiveHandOff: async ({ branch }) => ({
			worktreePath: sandbox.repoPath,
			branch,
			baseRef: "main",
		}),
	}));
	const read = async () => {
		const events = await h.events();
		const nodes = new Map(
			events
				.filter((event) => event.type === "StepStarted")
				.map((event) => [event.stepId, event.payload.nodeId]),
		);
		const ends = new Map(
			events
				.filter((event) => event.type === "StepEnded")
				.map((event) => [nodes.get(event.stepId), event.payload.outcome]),
		);
		return {
			outcomes: onB.map((id) => ends.get(id)),
			pushes,
			handedOff: payloads(events, "HandedOff").length,
		};
	};
	await drive(h, { inputs: {} });
	return { h, read };
}

describe("steps of one run that need the same Hand-off", () => {
	test("three that start together all start, and the work moves once", async () => {
		const { read } = await pushing(["two", "three", "four"], () => false);
		expect(await read()).toEqual({
			outcomes: ["pass", "pass", "pass"],
			pushes: 1,
			handedOff: 1,
		});
	});

	test("a Hand-off that fails is not kept: the next try makes a new one", async () => {
		const { h, read } = await pushing(["two"], (push) => push === 1);
		expect(await read()).toEqual({
			outcomes: ["error"],
			pushes: 1,
			handedOff: 0,
		});
		await drive(h, inputOf({ kind: "goto", nodeId: "two", update: {} }));
		expect(await read()).toEqual({
			outcomes: ["pass"],
			pushes: 2,
			handedOff: 1,
		});
	});
});
