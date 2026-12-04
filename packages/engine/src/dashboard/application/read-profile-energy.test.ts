import { expect, test } from "bun:test";
import { FLOW_VERSION, type Flow } from "@nightshift/flows";
import { NIGHT_SHIFT } from "../../contract";
import type { RunDetail, RunSummary } from "../../read";
import {
	inMemoryDashboardPorts,
	NO_METRICS,
	runSummaryOf,
} from "../adapters/out/in-memory-neighbours";
import { readProfileEnergy } from "./read-profile-energy";

const flowWith = (profile: string): Flow =>
	({
		version: FLOW_VERSION,
		inputs: [],
		outputs: [],
		start: "write",
		nodes: [
			{
				id: "write",
				type: "agent",
				position: { x: 0, y: 0 },
				prompt: "Write.",
				profile: { device: "d1", profile },
			},
		],
		edges: [],
	}) as unknown as Flow;

function runOn(
	id: string,
	profile: string,
	tokens: number,
	outcome: string,
): RunDetail {
	const step = {
		id: `${id}-s`,
		nodeId: "write",
		endedAt: 2,
		outcome,
		metrics: {
			...NO_METRICS,
			models: {
				"claude-sonnet-4-5": {
					input: 0,
					output: tokens,
					cacheRead: 0,
					cacheWrite: 0,
				},
			},
		},
	} as unknown as RunDetail["steps"][number];
	const summary: RunSummary = runSummaryOf({ id, flowName: "night" });
	return { ...summary, flow: flowWith(profile), steps: [step] } as RunDetail;
}

const runsOn = (
	profile: string,
	tokens: number,
	outcomes: readonly string[],
): RunDetail[] =>
	outcomes.map((outcome, index) =>
		runOn(`${profile}${index}`, profile, tokens, outcome),
	);

const FIVE_DONE = ["done", "done", "done", "done", "done"];

test("a profile that used less energy on this step and did as well gets a leaf", async () => {
	const ports = inMemoryDashboardPorts();
	ports.setRuns("s1", [
		...runsOn("opus", 3000, ["done", "done", "done", "done", "error"]),
		...runsOn("sonnet", 1000, FIVE_DONE),
		...runsOn("haiku", 500, ["done", "error", "error", "done", "done"]),
		...runsOn("mini", 200, ["done", "done"]),
	]);
	expect(
		await readProfileEnergy(ports)(NIGHT_SHIFT, {
			spaceId: "s1",
			projectId: "p1",
			flowName: "night",
			nodeId: "write",
			profile: "opus",
		}),
	).toEqual([
		{ profile: "sonnet", leaf: { saves: 67, good: 5, runs: 5 } },
		{ profile: "haiku", leaf: null },
		{ profile: "mini", leaf: null },
		{ profile: "opus", leaf: null },
	]);
});

test("without 5 runs on the current profile, no profile gets a leaf", async () => {
	const ports = inMemoryDashboardPorts();
	ports.setRuns("s1", [
		...runsOn("opus", 3000, ["done", "done"]),
		...runsOn("sonnet", 1000, FIVE_DONE),
	]);
	const read = await readProfileEnergy(ports)(NIGHT_SHIFT, {
		spaceId: "s1",
		projectId: "p1",
		flowName: "night",
		nodeId: "write",
		profile: "opus",
	});
	expect(read.every((one) => one.leaf === null)).toBe(true);
});
