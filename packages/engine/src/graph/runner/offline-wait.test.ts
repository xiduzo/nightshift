import { afterAll, beforeAll, expect, test } from "bun:test";
import { fakeHarness, reportingScript } from "@nightshift/agents/testing";
import { run } from "@nightshift/db/schema";
import type { EndNode, Flow } from "@nightshift/flows";
import { eq } from "drizzle-orm";
import { fallbackKey } from "../../contract";
import type { Device } from "../../device";
import { getRunRow } from "../../log/run-row/run-row";
import {
	agent,
	command,
	flowOf,
	type Harness,
	payloads,
	placementOn,
	type StartOptions,
	startRun,
	testRunner,
} from "../../testing/graph";
import {
	createSandbox,
	type Sandbox,
	TEST_DEVICE_ID,
	testDevice,
	waitFor,
} from "../../testing/test-support";

const MINUTE = 20;
const LOOKS = 4 * MINUTE;

let sandbox: Sandbox;
beforeAll(async () => {
	sandbox = await createSandbox();
});
afterAll(async () => {
	await sandbox.cleanup();
});

type Away = { online: boolean; looks: number };

function moving(device: Device): Device {
	return {
		...device,
		handOff: async () => ({ commit: "c0ffee", branch: "nightshift/test" }),
		receiveHandOff: async ({ branch }) => ({
			worktreePath: sandbox.repoPath,
			branch,
			baseRef: "main",
		}),
	};
}

function awayDevice(h: Harness, away: Away): Device {
	const here = testDevice(h.local);
	return moving({
		...testDevice(h.local, "b"),
		name: "host-1",
		state: async () => {
			away.looks++;
			return { ...(await here.state()), online: away.online };
		},
	});
}

function runnerOf(h: Harness, deviceById: (id: string) => Device) {
	return testRunner(h, {
		overdueSweepMs: 3_600_000,
		shared: { minuteMs: MINUTE, placement: placementOn(deviceById) },
	});
}

async function waiting(
	flow: Flow,
	options: StartOptions = {},
	devices: (h: Harness, there: Device) => (id: string) => Device = (
		h,
		there,
	) => {
		const here = moving(testDevice(h.local));
		return (id) => (id === "b" ? there : here);
	},
	prepare: (h: Harness) => Promise<void> = async () => {},
) {
	const h = await startRun(sandbox, flow, options);
	await prepare(h);
	const away: Away = { online: false, looks: 0 };
	const deviceById = devices(h, awayDevice(h, away));
	const runner = runnerOf(h, deviceById);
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
	return { h, away, begun, runner, deviceById };
}

const onB = () => flowOf([command("work", "true", { device: "b" })]);

const count = async (h: Harness, type: string) =>
	(await h.log.events(h.runId)).filter((event) => event.type === type).length;

const finished = (h: Harness, label: string) =>
	waitFor(async () => (await h.log.state(h.runId)).status === "finished", {
		label,
		timeoutMs: LOOKS,
	});

test("a computer that stays offline for 30 minutes: the run shows that it waits and since when, with no time that is later than the next look, and the log gets 1 wait in place of 30", async () => {
	const { h, away, begun } = await waiting(onB());
	await Bun.sleep(30 * MINUTE);

	const state = await h.log.state(h.runId);
	expect(state.status).toBe("sleeping");
	expect(state.waits.map((wait) => wait.payload)).toEqual([
		{
			reason: "device-offline",
			message: "host-1 is offline. The step starts when it is back.",
			since: begun?.since as number,
			until: null,
			deviceId: "b",
			deviceName: "host-1",
		},
	]);
	expect(begun?.since).toEqual(expect.any(Number));
	expect(away.looks).toBeGreaterThan(15);
	expect(await count(h, "WaitStarted")).toBe(1);
	expect(await count(h, "WaitEnded")).toBe(0);
}, 20_000);

test("a computer that comes back with no word of it: the step starts at the next look", async () => {
	const { h, away } = await waiting(onB());
	await Bun.sleep(3 * MINUTE);
	away.online = true;

	await finished(h, "the step to start after the computer is back");

	const events = await h.log.events(h.runId);
	expect(payloads(events, "WaitStarted")).toHaveLength(1);
	expect(payloads(events, "WaitEnded")).toEqual([
		{ early: true, by: "daemon" },
	]);
}, 20_000);

test("a backup computer that gets the agent it lacked, while the step's computer stays offline: the step moves to it at the next look", async () => {
	const harness = fakeHarness(reportingScript("pass", "Done"));
	const work = agent("work", "Work.", { harness: "codex", device: "b" });
	const backup = { ready: false };
	const { h, away } = await waiting(
		flowOf([work]),
		{ harness, harnessName: "codex" },
		(h, there) => {
			const here = testDevice(h.local, TEST_DEVICE_ID, "here");
			const lacking: Device = {
				...here,
				capabilities: async (query) => {
					const has = await here.capabilities(query);
					return backup.ready ? has : { ...has, harnesses: [] };
				},
			};
			return (id) => (id === "b" ? there : lacking);
		},
		async (h) => {
			await sandbox.db
				.update(run)
				.set({
					fallbacks: JSON.stringify({
						run: [],
						nodes: {
							[fallbackKey(work)]: [{ id: TEST_DEVICE_ID, name: "here" }],
						},
					}),
				})
				.where(eq(run.id, h.runId));
		},
	);
	await Bun.sleep(3 * MINUTE);
	expect(await count(h, "StepMoved")).toBe(0);
	expect(await count(h, "WaitStarted")).toBe(1);
	backup.ready = true;

	await finished(h, "the step to move to the backup");

	const events = await h.log.events(h.runId);
	expect(away.online).toBe(false);
	expect(payloads(events, "StepMoved")).toEqual([
		{ from: "b", to: TEST_DEVICE_ID },
	]);
	expect(harness.calls).toHaveLength(1);
	expect(payloads(events, "WaitStarted")).toHaveLength(1);
	expect(payloads(events, "WaitEnded")).toEqual([
		{ early: true, by: "daemon" },
	]);
}, 20_000);

test("a wait with a limit: the run shows the limit, and the step gives up at the limit, not at a later look", async () => {
	const done: EndNode = {
		id: "done",
		type: "end",
		position: { x: 0, y: 0 },
		status: "done",
		message: "Found it",
		report: { kind: "file", path: "report.md" },
	};
	const grace = 3;
	const { h, begun } = await waiting(
		flowOf([done], [], { policy: { networkGraceMinutes: grace } }),
		{},
		(_h, there) => () => there,
	);
	const since = begun?.since as number;
	expect(begun?.until).toBe(since + grace * MINUTE);

	await finished(h, "the End to give up");

	const events = await h.log.events(h.runId);
	const ended = events.findLast((event) => event.type === "RunEnded");
	expect((ended?.at ?? 0) - since).toBeGreaterThanOrEqual(grace * MINUTE);
	expect((ended?.at ?? 0) - since).toBeLessThan((grace + 1) * MINUTE);
	expect(payloads(events, "WaitStarted")).toHaveLength(1);
	expect(payloads(events, "RunWarned").map((warned) => warned.kind)).toEqual([
		"report",
	]);
}, 20_000);

test("after a restart of Night Shift: the first look starts the wait again once, then a computer that comes back starts the step at the next look", async () => {
	const { h, away, runner, deviceById } = await waiting(onB());
	await runner.release();
	const next = runnerOf(h, deviceById);
	next.restore(h.runId, await h.log.state(h.runId));

	await waitFor(async () => (await count(h, "WaitStarted")) === 2, {
		label: "the wait to start again",
		timeoutMs: LOOKS,
	});
	await Bun.sleep(5 * MINUTE);
	expect(await count(h, "WaitStarted")).toBe(2);
	expect(await count(h, "WaitEnded")).toBe(1);
	expect((await h.log.state(h.runId)).status).toBe("sleeping");
	away.online = true;

	await finished(h, "the step to start after the computer is back");
}, 20_000);
