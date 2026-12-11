import { afterAll, beforeAll, expect, test } from "bun:test";
import { getRunRow } from "../../log/run-row/run-row";
import {
	command,
	flowOf,
	type Harness,
	placementOn,
	startRun,
	testRunner,
} from "../../testing/graph";
import {
	createSandbox,
	type Sandbox,
	testDevice,
	waitFor,
} from "../../testing/test-support";

const MINUTE = 20;

let sandbox: Sandbox;
beforeAll(async () => {
	sandbox = await createSandbox();
});
afterAll(async () => {
	await sandbox.cleanup();
});

async function waitingFor(minutes: number) {
	const h = await startRun(
		sandbox,
		flowOf([command("work", "true", { device: "b" })]),
	);
	const away = { online: false, looks: 0 };
	const here = testDevice(h.local);
	const there = {
		...testDevice(h.local, "b"),
		name: "host-1",
		state: async () => {
			away.looks++;
			return { ...(await here.state()), online: away.online };
		},
	};
	const runner = testRunner(h, {
		overdueSweepMs: 3_600_000,
		shared: {
			minuteMs: MINUTE,
			placement: placementOn((id) => ({
				...(id === "b" ? there : here),
				handOff: async () => ({ commit: "c0ffee", branch: "nightshift/test" }),
				receiveHandOff: async ({ branch }) => ({
					worktreePath: sandbox.repoPath,
					branch,
					baseRef: "main",
				}),
			})),
		},
	});
	const started = performance.now();
	await runner.take(h.runId, {
		kind: "start",
		prepare: async () => ({
			row: await getRunRow(sandbox.db, h.runId),
			inputs: {},
			stopAt: null,
		}),
	});
	await waitFor(async () => (await h.log.state(h.runId)).status === "sleeping");
	const begun = (await h.log.state(h.runId)).waits[0]?.payload;
	await Bun.sleep(minutes * MINUTE - (performance.now() - started));
	return { h, away, begun };
}

const count = async (h: Harness, type: string) =>
	(await h.log.events(h.runId)).filter((event) => event.type === type).length;

test("a computer that stays offline for 30 minutes: the run shows that it waits and since when, and the log gets 2 waits in place of 30", async () => {
	const { h, away, begun } = await waitingFor(30);

	const state = await h.log.state(h.runId);
	expect(state.status).toBe("sleeping");
	expect(state.waits.map((wait) => wait.payload)).toMatchObject([
		{
			reason: "device-offline",
			message: "host-1 is offline. The step starts when it is back.",
			since: begun?.since,
		},
	]);
	expect(begun?.since).toEqual(expect.any(Number));
	expect(away.looks).toBeGreaterThan(15);
	const waits = await count(h, "WaitStarted");
	expect(waits).toBeGreaterThanOrEqual(2);
	expect(waits).toBeLessThanOrEqual(3);
	expect(await count(h, "WaitEnded")).toBe(waits - 1);
}, 20_000);

test("a computer that comes back with no word of it: the step starts at the next look, not at the next full check", async () => {
	const { h, away } = await waitingFor(3);
	expect(await count(h, "WaitStarted")).toBe(1);
	away.online = true;

	await waitFor(
		async () => (await h.log.state(h.runId)).status === "finished",
		{
			label: "the step to start after the computer is back",
			timeoutMs: 8 * MINUTE,
		},
	);

	const events = await h.log.events(h.runId);
	expect(events.filter((e) => e.type === "WaitStarted")).toHaveLength(1);
	expect(
		events.filter((e) => e.type === "WaitEnded").map((e) => e.payload),
	).toEqual([{ early: true, by: "daemon" }]);
}, 20_000);
