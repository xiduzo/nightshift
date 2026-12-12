import { afterAll, beforeAll, expect, test } from "bun:test";
import { fakeHarness, reportingScript } from "@nightshift/agents/testing";
import { run } from "@nightshift/db/schema";
import type { EndNode, Flow } from "@nightshift/flows";
import { now } from "@nightshift/time";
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

const MINUTE = 60_000;
const NO_HANG = { timeoutMs: 45_000 };
const TEST_LIMIT = 60_000;

let sandbox: Sandbox;
beforeAll(async () => {
	sandbox = await createSandbox();
});
afterAll(async () => {
	await sandbox.cleanup();
});

type Away = { online: boolean; looks: number };
type Clock = { at: number } | "real";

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

function runnerOf(
	h: Harness,
	deviceById: (id: string) => Device,
	clock: Clock,
) {
	return testRunner(h, {
		overdueSweepMs: 3_600_000,
		shared: {
			placement: placementOn(deviceById),
			...(clock === "real"
				? { minuteMs: 5 }
				: { minuteMs: MINUTE, now: () => clock.at }),
		},
	});
}

const statusOf = async (h: Harness) => (await h.log.state(h.runId)).status;

const count = async (h: Harness, type: string) =>
	(await h.log.events(h.runId)).filter((event) => event.type === type).length;

const finished = (h: Harness) =>
	waitFor(async () => (await statusOf(h)) === "finished", {
		...NO_HANG,
		label: "the run to finish",
	});

type Waiting = {
	options?: StartOptions;
	clock?: Clock;
	devices?(h: Harness, there: Device): (id: string) => Device;
	prepare?(h: Harness): Promise<void>;
};

async function waiting(flow: Flow, set: Waiting = {}) {
	const clock = set.clock ?? { at: now() };
	const h = await startRun(sandbox, flow, set.options);
	await set.prepare?.(h);
	const away: Away = { online: false, looks: 0 };
	const there = awayDevice(h, away);
	const here = moving(testDevice(h.local));
	const deviceById =
		set.devices?.(h, there) ?? ((id: string) => (id === "b" ? there : here));
	const runner = runnerOf(h, deviceById, clock);
	await runner.take(h.runId, {
		kind: "start",
		prepare: async () => ({
			row: await getRunRow(sandbox.db, h.runId),
			inputs: {},
			stopAt: null,
		}),
	});
	await waitFor(async () => (await statusOf(h)) === "sleeping", {
		...NO_HANG,
		label: "the step to wait for its computer",
	});
	const begun = (await h.log.state(h.runId)).waits[0]?.payload;
	const timer = (by: typeof runner = runner) =>
		by.take(h.runId, { kind: "wake", early: false }, { whenFull: "queue" });
	const look = async (by: typeof runner = runner) => {
		if (clock !== "real") clock.at += MINUTE;
		return timer(by);
	};
	return { h, away, begun, runner, deviceById, clock, look, timer };
}

const onB = () => flowOf([command("work", "true", { device: "b" })]);

test(
	"a computer that stays offline for 30 looks: each look asks for it, the run shows that it waits and since when with no later time, and the log gets 1 wait in place of 30",
	async () => {
		const { h, away, begun, look } = await waiting(onB());
		const asked = away.looks;
		for (let minute = 0; minute < 30; minute++) {
			expect(await look()).toEqual({ kind: "unchanged" });
		}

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
		expect(away.looks - asked).toBeGreaterThanOrEqual(30);
		expect(await count(h, "WaitStarted")).toBe(1);
		expect(await count(h, "WaitEnded")).toBe(0);
	},
	TEST_LIMIT,
);

test(
	"a computer that comes back with no word of it: the first look after starts the step",
	async () => {
		const { h, away, look } = await waiting(onB());
		for (let minute = 0; minute < 3; minute++) await look();
		expect(await statusOf(h)).toBe("sleeping");
		away.online = true;

		expect(await look()).toEqual({ kind: "driving" });
		await finished(h);

		const events = await h.log.events(h.runId);
		expect(payloads(events, "WaitStarted")).toHaveLength(1);
		expect(payloads(events, "WaitEnded")).toEqual([
			{ early: true, by: "daemon" },
		]);
	},
	TEST_LIMIT,
);

test(
	"a backup computer that gets the agent it lacked, while the step's computer stays offline: the first look after moves the step to it",
	async () => {
		const harness = fakeHarness(reportingScript("pass", "Done"));
		const work = agent("work", "Work.", { harness: "codex", device: "b" });
		const backup = { ready: false };
		const { h, away, look } = await waiting(flowOf([work]), {
			options: { harness, harnessName: "codex" },
			devices: (h, there) => {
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
			prepare: async (h) => {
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
		});
		for (let minute = 0; minute < 3; minute++) {
			expect(await look()).toEqual({ kind: "unchanged" });
		}
		expect(await count(h, "StepMoved")).toBe(0);
		expect(await count(h, "WaitStarted")).toBe(1);
		backup.ready = true;

		expect(await look()).toEqual({ kind: "driving" });
		await finished(h);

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
	},
	TEST_LIMIT,
);

test(
	"a wait with a limit: the run shows the limit, a look or a timer before the limit changes nothing, and the timer at the limit ends the wait",
	async () => {
		const done: EndNode = {
			id: "done",
			type: "end",
			position: { x: 0, y: 0 },
			status: "done",
			message: "Found it",
			report: { kind: "file", path: "report.md" },
		};
		const grace = 3;
		const start = now();
		const clock = { at: start };
		const { h, begun, look, timer } = await waiting(
			flowOf([done], [], { policy: { networkGraceMinutes: grace } }),
			{ clock, devices: (_h, there) => () => there },
		);
		const limit = start + grace * MINUTE;
		expect(begun).toMatchObject({ since: start, until: limit });

		expect(await look()).toEqual({ kind: "unchanged" });
		expect(await look()).toEqual({ kind: "unchanged" });
		clock.at = limit - 1;
		expect(await timer()).toEqual({ kind: "unchanged" });
		expect(await statusOf(h)).toBe("sleeping");
		expect(await count(h, "WaitEnded")).toBe(0);

		clock.at = limit;
		expect(await timer()).toEqual({ kind: "driving" });
		await finished(h);

		const events = await h.log.events(h.runId);
		expect(payloads(events, "WaitStarted")).toHaveLength(1);
		expect(payloads(events, "WaitEnded")).toEqual([{ early: false }]);
		expect(payloads(events, "RunWarned").map((warned) => warned.kind)).toEqual([
			"report",
		]);
	},
	TEST_LIMIT,
);

test(
	"after a restart of Night Shift: the first look starts the wait again once, later looks write nothing, and a computer that comes back starts the step at the first look after",
	async () => {
		const { h, away, runner, deviceById, clock, look } = await waiting(onB());
		await runner.release();
		const next = runnerOf(h, deviceById, clock);

		expect(await look(next)).toEqual({ kind: "driving" });
		await waitFor(
			async () =>
				(await count(h, "WaitStarted")) === 2 &&
				(await statusOf(h)) === "sleeping",
			{ ...NO_HANG, label: "the wait to start again" },
		);
		for (let minute = 0; minute < 5; minute++) {
			expect(await look(next)).toEqual({ kind: "unchanged" });
		}
		expect(await count(h, "WaitStarted")).toBe(2);
		expect(await count(h, "WaitEnded")).toBe(1);
		expect(await statusOf(h)).toBe("sleeping");
		away.online = true;

		expect(await look(next)).toEqual({ kind: "driving" });
		await finished(h);
		expect(await count(h, "WaitStarted")).toBe(2);
	},
	TEST_LIMIT,
);

test(
	"the timer of the run makes the looks by itself: one look after the other comes while the computer is offline, with no event, and the step starts when it is back",
	async () => {
		const { h, away } = await waiting(onB(), { clock: "real" });
		const asked = away.looks;

		await waitFor(() => away.looks - asked >= 5, {
			...NO_HANG,
			label: "five looks of the timer",
		});
		expect(await count(h, "WaitStarted")).toBe(1);
		expect(await count(h, "WaitEnded")).toBe(0);
		away.online = true;

		await finished(h);
		const events = await h.log.events(h.runId);
		expect(payloads(events, "WaitStarted")).toHaveLength(1);
		expect(payloads(events, "WaitEnded")).toEqual([
			{ early: true, by: "daemon" },
		]);
	},
	TEST_LIMIT,
);
