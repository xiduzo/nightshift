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

test("groups the steps of a node by profile, with the usual energy and the good outcomes", async () => {
	const ports = inMemoryDashboardPorts();
	ports.setRuns("s1", [
		runOn("a1", "opus", 3000, "done"),
		runOn("a2", "opus", 3000, "done"),
		runOn("b1", "sonnet", 1000, "done"),
		runOn("b2", "sonnet", 1000, "error"),
	]);
	expect(
		await readProfileEnergy(ports)(NIGHT_SHIFT, {
			spaceId: "s1",
			projectId: "p1",
			flowName: "night",
			nodeId: "write",
		}),
	).toEqual([
		{ profile: "opus", runs: 2, good: 2, usualWh: 3 },
		{ profile: "sonnet", runs: 2, good: 1, usualWh: 1 },
	]);
});
