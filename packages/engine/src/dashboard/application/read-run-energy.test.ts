import { expect, test } from "bun:test";
import { NIGHT_SHIFT } from "../../contract";
import type { RunDetail, RunSummary } from "../../read";
import {
	inMemoryDashboardPorts,
	NO_METRICS,
	runSummaryOf,
} from "../adapters/out/in-memory-neighbours";
import { readRunEnergy } from "./read-run-energy";

const output = (tokens: number): RunSummary["metrics"] => ({
	...NO_METRICS,
	models: {
		"claude-sonnet-4-5": {
			input: 0,
			output: tokens,
			cacheRead: 0,
			cacheWrite: 0,
		},
	},
});

function spaceWith(runs: RunSummary[]) {
	const ports = inMemoryDashboardPorts();
	ports.setRuns(
		"s1",
		runs.map((run) => ({ ...run, steps: [] }) as unknown as RunDetail),
	);
	return (runId: string) =>
		readRunEnergy(ports)(NIGHT_SHIFT, { spaceId: "s1", runId });
}

const usual = [1000, 1000, 1100, 900, 1000].map((tokens, i) =>
	runSummaryOf({
		id: `u${i}`,
		flowName: "night",
		createdAt: i,
		metrics: output(tokens),
	}),
);

test("a run against the usual run of its flow", async () => {
	const big = runSummaryOf({
		id: "big",
		flowName: "night",
		createdAt: 9,
		metrics: output(1600),
	});
	const read = spaceWith([...usual, big]);
	expect(await read("u0")).toMatchObject({
		wh: 1,
		position: { kind: "typical" },
		runs: 6,
	});
	expect(await read("big")).toMatchObject({
		wh: 1.6,
		position: { kind: "above", percent: 60, marked: true },
	});
});

test("a run without tokens has no energy, and too few runs give no position", async () => {
	const read = spaceWith([
		runSummaryOf({ id: "none", flowName: "night" }),
		runSummaryOf({ id: "one", flowName: "night", metrics: output(500) }),
	]);
	expect(await read("none")).toBeNull();
	expect(await read("one")).toMatchObject({
		wh: 0.5,
		position: null,
		runs: 1,
		needs: 5,
	});
});

test("a run gives its models and its measured computer apart", async () => {
	const read = spaceWith([
		runSummaryOf({
			id: "metered",
			flowName: "night",
			metrics: { ...output(1000), computer: { wh: 2, kind: "measured" } },
		}),
	]);
	expect(await read("metered")).toMatchObject({
		wh: 3,
		measuredWh: 2,
		modelsWh: 1,
	});
});
