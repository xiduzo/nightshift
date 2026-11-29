import { describe, expect, test } from "bun:test";
import { NIGHT_SHIFT } from "../../contract";
import {
	inMemoryDashboardPorts,
	runSummaryOf,
} from "../adapters/out/in-memory-neighbours";
import { readNoteEffects } from "./read-note-effects";

const HOUR = 60 * 60 * 1000;

const ran = (hour: number, flowName = "night") =>
	runSummaryOf({
		flowName,
		createdAt: hour * HOUR,
		endedAt: hour * HOUR + 60_000,
	});

const request = { spaceId: "s1", projectId: "p1" };
const note = { id: "n1", text: "Use bun.", flow: "night", at: 3 * HOUR };

describe("whether the kept notes of a project helped", () => {
	test("compares the runs of each flow that got a note, and reads its revisions, for the actor", async () => {
		const ports = inMemoryDashboardPorts();
		ports.setRuns("s1", [ran(1), ran(2), ran(3), ran(4), ran(1, "week")]);
		ports.setRevisions("p1", "night", [
			{
				id: "rev-1",
				at: 3.5 * HOUR,
				kind: "save",
				person: null,
				device: { id: "device-1", name: "this computer" },
				current: true,
				changes: null,
			},
		]);
		const effects = await readNoteEffects(ports)(NIGHT_SHIFT, {
			...request,
			moments: [note, { ...note, id: "n2", flow: "week", at: 9 * HOUR }],
		});
		expect(effects).toMatchObject({
			n1: [
				{
					flow: "night",
					since: 3 * HOUR,
					before: { runs: 2 },
					after: { runs: 2 },
					verdict: "few",
					flowChanged: true,
				},
			],
			n2: [{ flow: "week", before: { runs: 1 }, after: { runs: 0 } }],
		});
		expect(ports.asked.map(({ port, request }) => [port, request])).toEqual([
			["runs.list", request],
			["flows.revisions", { ...request, name: "night" }],
			["flows.revisions", { ...request, name: "week" }],
		]);
	});

	test("a flow whose revisions cannot be read has no changes, and no note reads nothing", async () => {
		const ports = inMemoryDashboardPorts();
		ports.setRuns("s1", [ran(1), ran(3)]);
		expect(
			await readNoteEffects(ports)(NIGHT_SHIFT, { ...request, moments: [] }),
		).toEqual({});
		expect(ports.asked).toEqual([]);
		ports.refuse("flows.revisions", new Error("The flow is gone."));
		const effects = await readNoteEffects(ports)(NIGHT_SHIFT, {
			...request,
			moments: [note],
		});
		expect(effects.n1?.[0]).toMatchObject({ flowChanged: false });
	});
});
