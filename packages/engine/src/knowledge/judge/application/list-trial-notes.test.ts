import { describe, expect, test } from "bun:test";
import { parseInstant } from "@nightshift/time";
import { noteId } from "../../../contract";
import { DAY, judgePorts, NOW } from "../test-support";
import { listTrialNotes } from "./list-trial-notes";

const NEW = noteId("Use the new port.");
const OLD = noteId("Use the old port.");
const FLOW = { kind: "flow", flow: "nightly" } as const;

describe("listTrialNotes", () => {
	test("each note on trial with its record, how far its trial is and the last change, the newest trial first", async () => {
		const ports = await judgePorts();
		await ports.put(
			"learnings/trial/flows/nightly/run-1.md",
			`- Use the new port.\n  On trial since 2023-11-10.\n  Replaces the kept note ${OLD}.\n- Older.\n  On trial since 2023-11-02.\n`,
		);
		await ports.put(
			"learnings/accepted/flows/nightly/run-0.md",
			"- Use the old port.\n  Kept by Ada on 2023-11-01.\n",
		);
		const at = parseInstant("2023-11-11T00:00:00Z");
		for (const runId of ["r1", "r2"]) {
			await ports.logged({
				type: "KnowledgeNotesGiven",
				at,
				runId,
				stepId: "s1",
				payload: { notes: [NEW], leftOut: 0 },
			});
		}
		await ports.logged({
			type: "KnowledgeNotesJudged",
			at,
			runId: "r1",
			sessionId: "x",
			payload: { helped: [NEW], wrong: [] },
		});
		await ports.logged({
			type: "KnowledgeNoteChanged",
			at,
			runId: "r0",
			stepId: "s1",
			payload: {
				note: NEW,
				change: "trial-started",
				noteScope: FLOW,
				file: "learnings/trial/flows/nightly/run-1.md",
			},
		});
		const list = await listTrialNotes(ports)({ projectId: "p1" });
		expect(list).toEqual([
			{
				id: NEW,
				text: "Use the new port.",
				scope: FLOW,
				origin: "learned",
				file: "learnings/trial/flows/nightly/run-1.md",
				day: "2023-11-10",
				replaces: { id: OLD, text: "Use the old port." },
				given: 2,
				helped: 1,
				wrong: 0,
				seenAgain: 0,
				progress: { runs: 2, runsNeeded: 5, days: 4, daysNeeded: 14 },
				lastChange: {
					change: "trial-started",
					reason: null,
					at,
					runId: "r0",
				},
			},
			expect.objectContaining({
				id: noteId("Older."),
				day: "2023-11-02",
				replaces: null,
				given: 0,
				progress: { runs: 0, runsNeeded: 5, days: 12, daysNeeded: 14 },
				lastChange: null,
			}),
		]);
		expect(NOW - at).toBeLessThan(30 * DAY);
	});

	test("a project with no note on trial has none", async () => {
		const ports = await judgePorts();
		expect(await listTrialNotes(ports)({ projectId: "p1" })).toEqual([]);
	});
});
