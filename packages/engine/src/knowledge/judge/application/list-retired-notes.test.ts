import { describe, expect, test } from "bun:test";
import { NIGHT_SHIFT, noteId } from "../../../contract";
import { DAY, judgePorts, NOW } from "../test-support";
import { listRetiredNotes } from "./list-retired-notes";

describe("listRetiredNotes", () => {
	test("a note that a rule retired has that retire with its reason, and a note that a person retired has none", async () => {
		const ports = await judgePorts();
		const file = "learnings/retired/flows/nightly/run-1.md";
		await ports.put(
			file,
			"- By a rule.\n  Retired by Night Shift on 2023-11-13.\n  Steps reported it wrong.\n- By a person.\n  Retired by Ada on 2023-11-12.\n",
		);
		const changed = (text: string, change: "retired" | "trial-started") =>
			ports.logged({
				type: "KnowledgeNoteChanged",
				at: NOW - DAY,
				runId: "end",
				payload: {
					note: noteId(text),
					change,
					noteScope: { kind: "flow", flow: "nightly" },
					file,
					...(change === "retired" ? { reason: "wrong-reports" as const } : {}),
				},
			});
		await changed("By a rule.", "retired");
		await changed("By a person.", "trial-started");
		const list = await listRetiredNotes({
			...ports,
			retired: ports.kept.listRetiredLearnings,
		})(NIGHT_SHIFT, { spaceId: "space-1", projectId: "p1" });
		expect(
			list.map(({ text, retiredBy, reason, lastChange }) => ({
				text,
				retiredBy,
				reason,
				lastChange,
			})),
		).toEqual([
			{
				text: "By a rule.",
				retiredBy: "Night Shift",
				reason: "Steps reported it wrong.",
				lastChange: {
					change: "retired",
					reason: "wrong-reports",
					at: NOW - DAY,
					runId: "end",
				},
			},
			{
				text: "By a person.",
				retiredBy: "Ada",
				reason: null,
				lastChange: null,
			},
		]);
	});
});
