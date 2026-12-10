import { describe, expect, test } from "bun:test";
import type { NoteChangeKind, NoteChangeReason } from "../../../contract";
import { NIGHT_SHIFT, noteId } from "../../../contract";
import { DAY, judgePorts, NOW } from "../test-support";
import { readLearned } from "./read-learned";

const FLOW = { kind: "flow", flow: "nightly" } as const;
const RETIRED = "learnings/retired/flows/nightly/run-1.md";

async function setup() {
	const ports = await judgePorts();
	await ports.put(
		RETIRED,
		"- Wrong.\n  Retired by Night Shift on 2023-11-13.\n  Steps reported it wrong.\n",
	);
	const changed = (
		text: string,
		change: NoteChangeKind,
		at: number,
		reason?: NoteChangeReason,
		file = RETIRED,
	) =>
		ports.logged({
			type: "KnowledgeNoteChanged",
			at,
			runId: "end",
			payload: {
				note: noteId(text),
				change,
				noteScope: FLOW,
				file,
				...(reason ? { reason } : {}),
			},
		});
	const read = (days?: number) =>
		readLearned({ ...ports, retired: ports.kept.listRetiredLearnings })(
			NIGHT_SHIFT,
			{
				spaceId: "space-1",
				projectId: "p1",
				...(days !== undefined ? { days } : {}),
			},
		);
	return { ports, changed, read };
}

describe("readLearned", () => {
	test("counts what Night Shift learned, proved and restored in the last 7 days, lists what it retired, and says what waits", async () => {
		const { ports, changed, read } = await setup();
		ports.learned.waiting = 3;
		await changed("One.", "trial-started", NOW - DAY);
		await changed("Two.", "trial-started", NOW - 2 * DAY);
		await changed("Two.", "trial-started", NOW - DAY);
		await changed("One.", "kept", NOW - DAY, "not-worse");
		await changed("Wrong.", "retired", NOW - DAY, "wrong-reports");
		await changed("Restored.", "retired", NOW - DAY, "unused");
		await changed("Two.", "seen-again", NOW - DAY);
		await changed("Back.", "restored", NOW - DAY, "rule-corrected");
		await changed("Back too.", "restored", NOW - 2 * DAY, "rule-corrected");
		await changed("Old.", "trial-started", NOW - 8 * DAY);
		expect(await read()).toEqual({
			since: NOW - 7 * DAY,
			days: 7,
			learned: 2,
			proved: 1,
			restored: 2,
			retired: [
				{
					id: noteId("Wrong."),
					text: "Wrong.",
					scope: FLOW,
					file: RETIRED,
					reason: "wrong-reports",
					at: NOW - DAY,
				},
			],
			waiting: 3,
		});
		expect((await read(30)).learned).toBe(3);
	});
});
