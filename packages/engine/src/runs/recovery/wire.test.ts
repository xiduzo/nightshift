import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import type { LeaseNode } from "@nightshift/flows";
import { now } from "@nightshift/time";
import { combineHolds, type RunHolds, type Runner } from "../../graph";
import { createLeaseKeeper, createLeaseStore, leaseHolds } from "../../leases";
import { foldRun } from "../../log";
import { getRunRow } from "../../log/run-row/run-row";
import { parseCalledFlows, parseRunFlow } from "../../read";
import { RunRefusal } from "../../run-status";
import { defaultRunSettings } from "../../settings/settings";
import {
	command,
	edge,
	flowOf,
	type Harness,
	MINUTE,
	payloads,
	startRun,
	testRunner,
} from "../../testing/graph";
import {
	createSandbox,
	type Sandbox,
	waitFor,
} from "../../testing/test-support";
import { runnerTurns } from "../walk/adapters/out/runner-turns";
import { wireRecovery } from "./wire";

let sandbox: Sandbox;
let runners: Runner[];
let quiet: ReturnType<typeof spyOn>[];
beforeEach(async () => {
	sandbox = await createSandbox();
	runners = [];
	quiet = [
		spyOn(console, "error").mockImplementation(() => {}),
		spyOn(console, "warn").mockImplementation(() => {}),
	];
});
afterEach(async () => {
	for (const runner of runners) await runner.release();
	for (const spy of quiet) spy.mockRestore();
	await sandbox.cleanup();
});

const STACK: LeaseNode = {
	id: "own",
	type: "lease",
	position: { x: 0, y: 0 },
	name: "stack",
};

const SERVICE_AWAY =
	'The service "db" did not start again. Its computer cannot be reached now. Try again later.';

const stateOf = async (h: Harness) =>
	foldRun((await h.log.events(h.runId)) as never);

async function interruptedWithLease() {
	const leases = createLeaseKeeper({
		db: sandbox.db,
		store: createLeaseStore({ db: sandbox.db, now }),
		hostedElsewhere: async () => false,
		walkerId: async () => sandbox.deviceId,
		minuteMs: MINUTE,
	});
	const h = await startRun(
		sandbox,
		flowOf(
			[STACK, command("work", "test -f go || sleep 30")],
			[edge("1", "own", "held", "work")],
		),
		{ leases },
	);
	let away = true;
	const service: RunHolds = {
		ended: async () => {},
		notContinuing: async () => {},
		resuming: async () => {
			if (away) throw new RunRefusal("not-now", SERVICE_AWAY);
		},
	};
	const holds = combineHolds([
		leaseHolds({ keeper: leases, log: h.log }),
		service,
	]);
	const runnerOf = () => {
		const runner = testRunner(h, { overdueSweepMs: 3_600_000, holds });
		runners.push(runner);
		return runner;
	};
	const first = runnerOf();
	await first.take(h.runId, {
		kind: "start",
		prepare: async () => ({
			row: await getRunRow(sandbox.db, h.runId),
			inputs: {},
			stopAt: null,
		}),
	});
	await waitFor(
		async () =>
			[...(await stateOf(h)).steps.values()].some(
				(step) => step.nodeId === "work",
			),
		{ timeoutMs: 10_000, label: "the step after the Lease to start" },
	);
	await first.release();
	const next = runnerOf();
	const recovery = wireRecovery({
		openWork: {
			db: sandbox.db,
			log: h.log,
			bus: h.deps.shared.bus,
			flowOf: parseRunFlow,
			calledFlowsOf: parseCalledFlows,
			runHolds: holds,
		},
		waits: { db: sandbox.db, log: h.log },
		facts: h.log,
		turns: runnerTurns(next),
		holds: { start: (_spaceId, work) => work() },
		openRun: async (_actor, { runId }) => ({
			run: await h.log.row(runId),
			walkedHere: true,
		}),
		now,
		settings: () => defaultRunSettings(),
		schedulerOn: true,
		resumeGraceMs: 0,
	});
	const otherTakes = () =>
		leases.take(
			{ id: "other", spaceId: sandbox.spaceId, title: "Other run" },
			{ name: "stack" },
		);
	return {
		h,
		next,
		recovery,
		leases,
		otherTakes,
		serviceIsBack() {
			away = false;
		},
	};
}

test("an interrupted run whose resume is refused says why on the run, lets go of its lease, and a person can continue it", async () => {
	const { h, next, recovery, leases, otherTakes, serviceIsBack } =
		await interruptedWithLease();
	await recovery.recoverRuns();
	recovery.armResumes();
	await waitFor(async () => (await stateOf(h)).end?.reason !== STOPPED, {
		timeoutMs: 10_000,
		label: "the run to say why it did not continue",
	});

	const state = await stateOf(h);
	expect(state.status).toBe("interrupted");
	expect(state.end?.reason).toBe(
		`${STOPPED} It did not continue on its own: ${SERVICE_AWAY}`,
	);
	expect(state.ends).toHaveLength(1);
	expect(state.resumes).toEqual([]);
	expect((await otherTakes()).kind).toBe("held");

	await leases.release("other");
	serviceIsBack();
	await Bun.write(`${h.ctx.run.worktreePath}/go`, "");
	await next.take(h.runId, { kind: "resume", by: "person" });
	await waitFor(async () => (await stateOf(h)).status === "finished", {
		timeoutMs: 10_000,
		label: "the continued run to finish",
	});
	const taken = payloads(await h.events(), "LeaseTaken");
	expect(taken.at(-1)).toMatchObject({ name: "stack", again: true });
});

const STOPPED = "Night Shift stopped while this run ran.";
