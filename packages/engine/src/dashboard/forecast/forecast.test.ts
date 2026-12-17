import { describe, expect, test } from "bun:test";
import type { Flow } from "@nightshift/flows";
import {
	type ForecastRun,
	type ForecastStep,
	runForecast,
} from "./domain/forecast";

const flow = {
	nodes: [
		{ id: "spec", type: "agent" },
		{ id: "build", type: "agent" },
		{ id: "review", type: "decision", by: "model" },
		{ id: "approver", type: "decision", by: "person" },
		{ id: "done", type: "end" },
	],
	edges: [
		{ id: "e1", from: "spec", outcome: "done", to: "build" },
		{ id: "e2", from: "build", outcome: "done", to: "review" },
		{ id: "e3", from: "review", outcome: "pass", to: "approver" },
		{ id: "e4", from: "review", outcome: "changes", to: "build" },
		{ id: "e5", from: "approver", outcome: "yes", to: "done" },
	],
} as unknown as Pick<Flow, "nodes" | "edges">;

function step(
	nodeId: string,
	startedAt: number,
	endedAt: number | null,
	outcome: string | null = "done",
	gate = false,
): ForecastStep {
	return {
		nodeId,
		startedAt,
		endedAt,
		outcome,
		scope: null,
		gate: gate ? { openedAt: startedAt } : null,
	};
}

const passed = (sameFlow = true): ForecastRun => ({
	createdAt: 0,
	endedAt: 60,
	sameFlow,
	steps: [
		step("spec", 0, 10),
		step("build", 10, 40),
		step("review", 40, 50, "pass"),
		step("approver", 50, 60, "yes", true),
	],
});

const changed = (sameFlow = true): ForecastRun => ({
	createdAt: 0,
	endedAt: 90,
	sameFlow,
	steps: [
		step("spec", 0, 10),
		step("build", 10, 40),
		step("review", 40, 50, "changes"),
		step("build", 50, 70),
		step("review", 70, 80, "pass"),
		step("approver", 80, 90, "yes", true),
	],
});

const atBuild = { steps: [step("spec", 0, 10), step("build", 10, null, null)] };

describe("the forecast of a running run", () => {
	test("with no earlier run it gives only facts from the flow", () => {
		const forecast = runForecast(atBuild, flow, [], null);
		expect(forecast).toMatchObject({
			basis: "none",
			runs: 0,
			nodeId: "build",
			nodeStartedAt: 10,
			stepAt: 2,
			stepsTotal: 5,
			lastMs: null,
			stepMs: null,
			leftMs: null,
			aheadMs: [],
		});
		expect(forecast.routes).toEqual([
			expect.objectContaining({ outcome: "pass", steps: 2, ends: false }),
			expect.objectContaining({ outcome: "changes", kind: "back", steps: 2 }),
		]);
	});

	test("with 1 or 2 earlier runs it gives the times of the last one", () => {
		const forecast = runForecast(atBuild, flow, [changed(), passed()], null);
		expect(forecast).toMatchObject({
			basis: "last",
			lastMs: 80,
			lastStepMs: 30,
		});
		const [ahead, back] = forecast.routes;
		expect(ahead).toMatchObject({
			kind: "ahead",
			lastTry: 2,
			gate: { nodeId: "approver", lastAsked: true },
		});
		expect(back).toMatchObject({ kind: "back", lastTimes: 1, lastTry: 1 });
	});

	test("the time a person answers a Gate does not count", () => {
		const forecast = runForecast(atBuild, flow, [passed()], null);
		expect(forecast.lastMs).toBe(50);
	});

	test("the usual time is the time of the current step", () => {
		const runs = [passed(), changed(), passed()];
		expect(runForecast(atBuild, flow, runs, null).stepMs).toMatchObject({
			min: 30,
			max: 30,
			count: 3,
		});
	});

	test("routes start at the next branch and name the Gate that asks you", () => {
		const runs = [passed(), changed(), passed(), passed()];
		const forecast = runForecast(atBuild, flow, runs, null);
		expect(forecast.basis).toBe("range");
		expect(forecast.routes).toEqual([
			expect.objectContaining({
				outcome: "pass",
				from: "review",
				to: "approver",
				kind: "ahead",
				ends: false,
				gate: { nodeId: "approver", lastAsked: true },
				leftMs: expect.objectContaining({ count: 3, median: 40 }),
			}),
			expect.objectContaining({
				outcome: "changes",
				to: "build",
				kind: "back",
				gate: null,
				extraMs: expect.objectContaining({ min: 30, max: 30, count: 1 }),
			}),
		]);
		expect(forecast.leftMs).toMatchObject({ min: 40, max: 70, count: 4 });
		expect(forecast.stepsTotal).toBe(4);
	});

	test("a route with no Gate says the run ends", () => {
		const open = {
			...flow,
			nodes: flow.nodes.filter((node) => node.id !== "approver"),
			edges: flow.edges.map((edge) =>
				edge.to === "approver" ? { ...edge, to: "done" } : edge,
			),
		} as Pick<Flow, "nodes" | "edges">;
		const [ahead] = runForecast(atBuild, open, [], null).routes;
		expect(ahead).toMatchObject({ ends: true, gate: null, steps: 1 });
	});

	test("the steps ahead come from the run closest to the usual time", () => {
		const runs = [passed(), changed(), passed()];
		expect(runForecast(atBuild, flow, runs, null).aheadMs).toEqual([10, 0]);
	});

	test("10 earlier runs give one usual time", () => {
		const runs = Array.from({ length: 10 }, () => passed());
		expect(runForecast(atBuild, flow, runs, null).basis).toBe("usual");
	});

	test("after a change it keeps the older times and says how many came before", () => {
		const runs = [passed(true), passed(false), passed(false), passed(false)];
		const forecast = runForecast(atBuild, flow, runs, 1_000);
		expect(forecast).toMatchObject({
			runs: 4,
			changed: { at: 1_000, runsBefore: 3 },
		});
	});

	test("3 runs of the new flow leave the older runs out", () => {
		const runs = [passed(), passed(), passed(), changed(false)];
		const forecast = runForecast(atBuild, flow, runs, 1_000);
		expect(forecast).toMatchObject({ runs: 3, changed: null });
	});
});
