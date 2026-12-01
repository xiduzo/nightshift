import { describe, expect, test } from "bun:test";
import { FLOW_VERSION, flowSchema } from "@nightshift/flows";
import { allowing } from "../../../access/adapters/out/in-memory-access";
import { NIGHT_SHIFT } from "../../../contract";
import { inMemorySourcesPorts } from "../adapters/out/in-memory-neighbours";
import { listFillingFlows } from "./list-filling-flows";
import { listKnowledgeSources } from "./list-knowledge-sources";

const SPACE = "space-1";
const request = { spaceId: SPACE, projectId: "p1" };

function setup() {
	const ports = inMemorySourcesPorts();
	ports.space.flows.saved.set(
		"web",
		flowSchema.parse({
			version: FLOW_VERSION,
			start: "sync",
			nodes: [
				{
					id: "sync",
					type: "call",
					position: { x: 0, y: 0 },
					flow: "kit:knowledge/web",
					inputs: { urls: "https://a.b" },
				},
			],
			edges: [],
		}),
	);
	const list = listKnowledgeSources({
		access: ports.access,
		files: ports.files,
		readers: ports.readers,
		fillingFlows: listFillingFlows(ports),
	});
	return { ports, list };
}

describe("listKnowledgeSources", () => {
	test("the listing, the flows that fill it with what the role allows, and whether the reader's secret is here", async () => {
		const { ports, list } = setup();
		const { documents, publish } = ports.sync;
		await publish("p1", "a.md", "A");
		await publish("p1", "learnings/proposed/run-1.md", "- One.\n- Two.\n");
		await (await documents.open("p1")).setReader({ kind: "firecrawl" });
		const overview = await list(NIGHT_SHIFT, {
			...request,
			may: { schedules: true },
		});
		expect(overview).toMatchObject({
			files: [{ path: "a.md", size: 1, changedAt: 1 }],
			tooLarge: false,
			proposed: 2,
			reviews: [],
			shared: false,
			learningMode: "auto",
			reader: { kind: "firecrawl" },
			readerReady: false,
			can: { save: true, remove: true, startRuns: true, schedules: true },
		});
		expect(overview.syncs.map(({ flow, may }) => [flow, may])).toEqual([
			["web", { sync: true, edit: true, remove: true, removeFiles: true }],
		]);
	});

	test("what a Member may do comes from the role, and schedules from this computer's owner", async () => {
		const { ports, list } = setup();
		const member = ports.access.as("member", SPACE);
		const overview = await list(member, {
			...request,
			may: { schedules: false },
		});
		expect(overview.can).toEqual({
			save: true,
			remove: true,
			startRuns: true,
			schedules: false,
		});
		expect(overview.syncs[0]?.may).toEqual({
			sync: true,
			edit: true,
			remove: true,
			removeFiles: true,
		});
	});

	test("a role that may do nothing sees each source with nothing to do", async () => {
		const { ports, list } = setup();
		const viewer = ports.access.as("viewer", SPACE);
		const overview = await list(viewer, {
			...request,
			may: { schedules: true },
		});
		expect(overview.can).toEqual({
			save: false,
			remove: false,
			startRuns: false,
			schedules: true,
		});
		expect(overview.syncs[0]?.may).toEqual({
			sync: false,
			edit: false,
			remove: false,
			removeFiles: false,
		});
	});

	test("only a Member of the Space reads the knowledge and its sources", async () => {
		const { ports, list } = setup();
		expect(
			await ports.access.whoMay("space-1", (actor) =>
				list(actor, {
					spaceId: "space-1",
					projectId: "p1",
					may: { schedules: false },
				}),
			),
		).toEqual(allowing("viewer", "member", "admin", "owner"));
	});
});
