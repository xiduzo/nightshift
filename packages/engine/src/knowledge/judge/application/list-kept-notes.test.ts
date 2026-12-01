import { describe, expect, test } from "bun:test";
import { NIGHT_SHIFT, noteId } from "../../../contract";
import { DAY, judgePorts, NOW, PROJECT_FLOWS } from "../test-support";
import { listKeptNotes } from "./list-kept-notes";

const VPN = noteId("The import needs the VPN.");
const FLOW = { kind: "flow", flow: "nightly" } as const;

describe("listKeptNotes", () => {
	test("each kept note has what the reports of the last 30 days said of it, and the last thing Night Shift did", async () => {
		const ports = await judgePorts();
		ports.flows.sources.set("p1", PROJECT_FLOWS);
		const file = "learnings/accepted/flows/nightly/run-1.md";
		await ports.put(
			file,
			"- The import needs the VPN.\n  Kept by Night Shift on 2023-11-12.\n- Plain.\n  Kept by Ada on 2023-11-12.\n",
			NOW - 2 * DAY,
		);
		const judged = (at: number, sessionId: string, helped: boolean) =>
			ports.logged({
				type: "KnowledgeNotesJudged",
				at,
				runId: `run-${sessionId}`,
				sessionId,
				payload: helped
					? { helped: [VPN], wrong: [] }
					: { helped: [], wrong: [VPN] },
			});
		await judged(NOW - DAY, "a", true);
		await judged(NOW - DAY, "b", true);
		await judged(NOW - DAY, "c", false);
		await judged(NOW - 40 * DAY, "d", false);
		const changed = (change: "kept" | "seen-again", at: number) =>
			ports.logged({
				type: "KnowledgeNoteChanged",
				at,
				runId: "end",
				payload: {
					note: VPN,
					change,
					noteScope: FLOW,
					file,
					...(change === "kept" ? { reason: "not-worse" as const } : {}),
				},
			});
		await changed("kept", NOW - 2 * DAY);
		await changed("seen-again", NOW - DAY);
		const list = await listKeptNotes({
			...ports,
			kept: ports.kept.listKeptLearnings,
		})(NIGHT_SHIFT, { spaceId: "space-1", projectId: "p1" });
		expect(list.find((note) => note.id === VPN)).toMatchObject({
			text: "The import needs the VPN.",
			by: "Night Shift",
			origin: "learned",
			given: 0,
			helped: 2,
			wrong: 1,
			seenAgain: 1,
			lastChange: {
				change: "kept",
				reason: "not-worse",
				at: NOW - 2 * DAY,
				runId: "end",
			},
		});
		expect(list.find((note) => note.text === "Plain.")).toMatchObject({
			helped: 0,
			wrong: 0,
			seenAgain: 0,
			lastChange: null,
		});
	});
});
