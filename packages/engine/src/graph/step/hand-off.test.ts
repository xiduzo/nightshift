import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { run } from "@nightshift/db/schema";
import { Refusal } from "@nightshift/refusal";
import { asDate, parseInstant } from "@nightshift/time";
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
import { insertRunRows } from "../../testing/run-rows";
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
	during: () => Promise<void> = () => Bun.sleep(20),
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
			await during();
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

	test("a Hand-off that fails ends each step that waited for it, and is not kept: the next try makes a new one", async () => {
		const { h, read } = await pushing(["two", "three"], (push) => push === 1);
		expect(await read()).toEqual({
			outcomes: ["error", "error"],
			pushes: 1,
			handedOff: 0,
		});
		await drive(h, inputOf({ kind: "goto", nodeId: "two", update: {} }));
		expect(await read()).toEqual({
			outcomes: ["pass", "error"],
			pushes: 2,
			handedOff: 1,
		});
	});

	test("two runs that move at the same time each make their own Hand-off", async () => {
		let entered = 0;
		const both = Promise.withResolvers<void>();
		const during = async () => {
			entered += 1;
			if (entered === 2) both.resolve();
			await Promise.race([both.promise, Bun.sleep(500)]);
		};
		const runs = await Promise.all([
			pushing(["two"], () => false, during),
			pushing(["two"], () => false, during),
		]);
		const moved = { outcomes: ["pass"], pushes: 1, handedOff: 1 };
		expect(await Promise.all(runs.map(({ read }) => read()))).toEqual([
			moved,
			moved,
		]);
		expect(new Set(runs.map(({ h }) => h.runId)).size).toBe(2);
	});
});

describe("a Hand-off that a branch of an earlier run refuses", () => {
	const EARLIER = "abcdef12-0000-4000-8000-000000000000";

	async function refusedBy(
		earlier: "failed" | "finished" | "running" | "unknown" | "none",
	): Promise<string | null | undefined> {
		const h = await startRun(
			sandbox,
			flowOf(
				[command("one", "true"), command("two", "true", { device: "b" })],
				[edge("e1", "one", "pass", "two")],
			),
		);
		if (earlier !== "unknown" && earlier !== "none") {
			await insertRunRows(sandbox.db, {
				...h.ctx.run,
				id: EARLIER,
				flowName: "fix-items",
				title: "Fix item 12",
				createdAt: asDate(parseInstant("2026-11-29T21:14:00Z")),
			});
			await h.log.append({
				type: "RunStarted",
				runId: EARLIER,
				payload: {
					projectId: h.ctx.run.projectId,
					flowName: "fix-items",
					title: "Fix item 12",
					start: "one",
					inputs: {},
				},
			});
			if (earlier !== "running") {
				await h.log.append({
					type: "RunEnded",
					runId: EARLIER,
					payload: { status: earlier, reason: null, endReason: "_OTHER" },
				});
			}
		}
		const here = { ...testDevice(h.local), name: "Mac" };
		const there = { ...testDevice(h.local, "b"), name: "host-1" };
		h.ctx.placement = placementOn((id) => ({
			...(id === "b" ? there : here),
			handOff: async () => ({ commit: "c0ffee", branch: "fix/item-12" }),
			receiveHandOff: async () => {
				throw new Refusal(
					"conflict",
					`The branch "fix/item-12" on this device has commits that the run does not have.${earlier === "none" ? "" : " The run abcdef12 has them."}`,
				);
			},
		}));
		await drive(h, { inputs: {} });
		return payloads(await h.events(), "StepEnded").at(-1)?.error;
	}

	const HAS =
		'host-1 could not take the run\'s work from Mac. The branch "fix/item-12" on host-1 has commits that this run does not have.';
	const FROM = `${HAS} They are from the run "Fix item 12" of the flow "fix-items", started on 29 Nov 2026, 21:14 UTC.`;

	test("an earlier run that failed: the words name it and say to resume it", async () => {
		expect(await refusedBy("failed")).toBe(
			`${FROM} Resume that run to finish its work.`,
		);
	});

	test("an earlier run that has not ended: the words say to let it finish", async () => {
		expect(await refusedBy("running")).toBe(
			`${FROM} That run has not ended. Let it finish the work.`,
		);
	});

	test("an earlier run that finished: the words name it and say to use another branch name", async () => {
		expect(await refusedBy("finished")).toBe(
			`${FROM} That run finished, and its work is still on that branch. Start a new run that uses another branch name.`,
		);
	});

	test("a run that this computer does not know: the words name the computer of the branch and no run", async () => {
		expect(await refusedBy("unknown")).toBe(
			`${HAS} They are from another run. Start a new run that uses another branch name.`,
		);
	});

	test("a branch that no run has: the words name the computer of the branch", async () => {
		expect(await refusedBy("none")).toBe(
			`${HAS} Start a new run that uses another branch name.`,
		);
	});
});
