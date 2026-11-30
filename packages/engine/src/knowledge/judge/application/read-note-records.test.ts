import { describe, expect, test } from "bun:test";
import { DAY, judgePorts, NOW } from "../test-support";
import { readNoteRecords } from "./read-note-records";

describe("readNoteRecords", () => {
	test("gives the record of each note of the last 30 days, by its id", async () => {
		const ports = await judgePorts();
		const given = (at: number, stepId: string) =>
			ports.logged({
				type: "KnowledgeNotesGiven",
				at,
				runId: "r1",
				stepId,
				payload: { notes: ["a", "b"], leftOut: 0 },
			});
		await given(NOW - DAY, "s1");
		await given(NOW - 2 * DAY, "s2");
		await given(NOW - 31 * DAY, "s3");
		await ports.logged({
			type: "KnowledgeNotesJudged",
			at: NOW - DAY,
			runId: "r1",
			sessionId: "x",
			payload: { helped: ["a"], wrong: ["b"] },
		});
		const records = await readNoteRecords(ports)({ projectId: "p1" });
		expect(Object.fromEntries(records)).toEqual({
			a: { given: 2, helped: 1, wrong: 0, seenAgain: 0 },
			b: { given: 2, helped: 0, wrong: 1, seenAgain: 0 },
		});
	});
});
