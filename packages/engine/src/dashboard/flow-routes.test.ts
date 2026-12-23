import { afterEach, beforeEach, expect, test } from "bun:test";
import { fakeHarness } from "@nightshift/agents/testing";
import type { Flow } from "@nightshift/flows";
import { FLOW_VERSION } from "@nightshift/flows";
import { NIGHT_SHIFT } from "../contract";
import type { Engine } from "../engine";
import type { SpaceEngine } from "../space-engine";
import { seedFlows } from "../testing/seed-flows";
import {
	createSandbox,
	type Sandbox,
	waitFor,
	withDevice,
} from "../testing/test-support";
import { createEngine } from "../wire";

let sandbox: Sandbox;
let controller: AbortController;
let engine: Engine;
let space: SpaceEngine;
let projectId: string;

function engineOn(signal: AbortSignal): Engine {
	return createEngine(
		withDevice({
			db: sandbox.db,
			harnesses: { "claude-code": fakeHarness() },
			dataDir: sandbox.dataDir,
		}),
		{ signal },
	);
}

beforeEach(async () => {
	sandbox = await createSandbox();
	controller = new AbortController();
	engine = engineOn(controller.signal);
	space = engine.space(sandbox.spaceId, NIGHT_SHIFT);
	projectId = (await space.addProject({ repoPath: sandbox.repoPath })).id;
});
afterEach(async () => {
	controller.abort();
	await sandbox.cleanup();
});

const checkFlow: Flow = {
	version: FLOW_VERSION,
	inputs: [{ name: "code", type: "text" }],
	outputs: [],
	start: "check",
	nodes: [
		{
			id: "check",
			type: "command",
			position: { x: 0, y: 0 },
			command: 'exit "{{code}}"',
			stdout: "text",
		},
		{ id: "done", type: "end", position: { x: 0, y: 0 }, status: "done" },
	],
	edges: [
		{ id: "check-pass-done", from: "check", outcome: "pass", to: "done" },
	],
};

async function endedRun(code: string): Promise<string> {
	const started = await space.startRun({
		projectId,
		flowName: "check",
		inputs: { code },
	});
	await waitFor(
		async () =>
			(await space.getRun(started.id)).endedAt === null ? null : true,
		{ label: "the check run" },
	);
	return started.id;
}

const request = () => ({
	spaceId: sandbox.spaceId,
	projectId,
	name: "check",
	timeZone: "UTC",
});

async function sameFromANewEngine() {
	const kept = await engine.dashboard.readFlowRoutes(NIGHT_SHIFT, request());
	const other = new AbortController();
	try {
		const fresh = await engineOn(other.signal).dashboard.readFlowRoutes(
			NIGHT_SHIFT,
			request(),
		);
		expect(kept).toEqual(fresh);
	} finally {
		other.abort();
	}
	return kept;
}

test("the routes of a flow are the same from an engine that read them before and from a new engine, as runs end and change", async () => {
	await seedFlows(space, projectId, { check: checkFlow });
	const first = await endedRun("0");
	expect(await sameFromANewEngine()).toMatchObject({
		runs: 1,
		edges: { "check-pass-done": 1 },
	});

	await endedRun("1");
	const two = await sameFromANewEngine();
	expect(two.runs).toBe(2);
	expect(two.stations.check?.outcomes).toEqual({ pass: 1, fail: 1 });

	await space.act(first, { kind: "useful", useful: true });
	expect(await sameFromANewEngine()).toEqual(two);
});
