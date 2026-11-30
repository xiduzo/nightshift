import { describe, expect, test } from "bun:test";
import type { Flow } from "@nightshift/flows";
import { foldRun } from "../../log";
import { deriveSteps } from "../../read/run-views";
import { command, edge, flowOf, startRun, walk } from "../../testing/graph";
import { sandboxPerTest } from "../../testing/sandbox-per-test";
import { compileFlow } from "./compile";

const sandbox = sandboxPerTest();

const plain = flowOf(
	[command("build", "true"), command("check", "true"), command("fix", "true")],
	[edge("e1", "build", "pass", "check"), edge("e2", "check", "fail", "fix")],
);
const sectioned: Flow = {
	...plain,
	sections: [
		{ id: "make", label: "Make", color: "blue", nodes: ["build", "check"] },
		{ id: "odd", label: "Odd", nodes: ["fix", "nowhere"] },
	],
};

async function shape(flow: Flow, ctx: Parameters<typeof compileFlow>[1]) {
	const graph = await compileFlow(flow, ctx).compile().getGraphAsync();
	return {
		nodes: Object.keys(graph.nodes).sort(),
		edges: graph.edges
			.map((e) => `${e.source}->${e.target}${e.conditional ? "?" : ""}`)
			.sort(),
	};
}

describe("Sections", () => {
	test("compile to the same graph", async () => {
		const h = await startRun(sandbox, sectioned);
		expect(await shape(sectioned, h.ctx)).toEqual(await shape(plain, h.ctx));
	});

	test("run the same steps", async () => {
		const runOf = async (flow: Flow) => {
			const { h, parked, next } = await walk(sandbox, flow);
			const events = await h.events();
			return {
				parked,
				next,
				types: events.map((e) => e.type),
				steps: deriveSteps(foldRun(events)).map((s) => [s.nodeId, s.outcome]),
			};
		};
		const withSections = await runOf(sectioned);
		expect(withSections.steps).toEqual([
			["build", "pass"],
			["check", "pass"],
		]);
		expect(withSections).toEqual(await runOf(plain));
	});
});
