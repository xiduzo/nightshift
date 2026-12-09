import { describe, expect, test } from "bun:test";
import { allowing } from "../../../access/adapters/out/in-memory-access";
import { NIGHT_SHIFT, noteId } from "../../../contract";
import { keptPorts, PROJECT_FLOWS } from "../test-support";
import { listKeptLearnings } from "./list-kept-learnings";

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_700_000_000_000;

async function setup(files: Record<string, string>) {
	const ports = await keptPorts();
	const log = ports;
	ports.flows.sources.set("p1", PROJECT_FLOWS);
	for (const [path, text] of Object.entries(files)) {
		await ports.sync.publish("p1", path, text, NOW - 50 * DAY, "here");
	}
	const list = () =>
		listKeptLearnings(ports)(NIGHT_SHIFT, {
			spaceId: "space-1",
			projectId: "p1",
		});
	return { ports, log, list };
}

describe("listKeptLearnings", () => {
	test("each kept note with its id, scope, who kept or told it, its day and its file, newest first", async () => {
		const { list } = await setup({
			"learnings/accepted/told-ada.md":
				"# Learnings people told\n\n- Use bun.\n  Told by Ada on 2023-11-10.\n",
			"learnings/accepted/flows/nightly/nodes/review/fix/run-1.md":
				"- The fix needs the VPN.\n  Kept by Ben on 2023-11-12.\n",
			"learnings/proposed/run-2.md": "- Waits.\n",
			"learnings/retired/told-ada.md": "- Retired.\n",
		});
		expect(await list()).toEqual([
			{
				id: noteId("The fix needs the VPN."),
				text: "The fix needs the VPN.",
				scope: { kind: "node", flow: "nightly", node: "review/fix" },
				by: "Ben",
				how: "kept",
				origin: "learned",
				day: "2023-11-12",
				file: "learnings/accepted/flows/nightly/nodes/review/fix/run-1.md",
				given: 0,
				lastGivenAt: null,
				doubt: null,
			},
			{
				id: noteId("Use bun."),
				text: "Use bun.",
				scope: { kind: "project" },
				by: "Ada",
				how: "told",
				origin: "told",
				day: "2023-11-10",
				file: "learnings/accepted/told-ada.md",
				given: 0,
				lastGivenAt: null,
				doubt: null,
			},
		]);
	});

	test("counts the steps that got a note in the last 30 days, from the log", async () => {
		const { list, log } = await setup({
			"learnings/accepted/told-ada.md":
				"- Use bun.\n  Told by Ada on 2023-11-01.\n- Ask first.\n  Told by Ada on 2023-11-01.\n",
		});
		const bun = noteId("Use bun.");
		const given = (daysAgo: number, stepId: string, notes: string[]) =>
			log.given({
				projectId: "p1",
				at: NOW - daysAgo * DAY,
				runId: "run-1",
				stepId,
				notes,
			});
		await given(40, "s0", [bun]);
		await given(5, "s1", [bun]);
		await given(4, "s1", [bun]);
		await given(2, "s2", [bun, noteId("Ask first.")]);
		await log.given({ projectId: "p2", at: NOW - DAY, notes: [bun] });
		const [first, second] = (await list()).sort((a, b) =>
			a.text.localeCompare(b.text),
		);
		expect(first).toMatchObject({
			text: "Ask first.",
			given: 1,
			lastGivenAt: NOW - 2 * DAY,
			doubt: null,
		});
		expect(second).toMatchObject({
			text: "Use bun.",
			given: 2,
			lastGivenAt: NOW - 2 * DAY,
			doubt: null,
		});
	});

	test("says the doubt about a note: stranded, left out or unused", async () => {
		const { list, log } = await setup({
			"learnings/accepted/flows/old-name/run-1.md": "- Stranded.\n",
			"learnings/accepted/told-ada.md":
				"- Left out.\n  Told by Ada on 2023-09-01.\n",
			"learnings/accepted/flows/nightly/run-0.md": "- Unused.\n",
		});
		for (const daysAgo of [40, 1]) {
			await log.given({
				projectId: "p1",
				at: NOW - daysAgo * DAY,
				runId: `run-${daysAgo}`,
				stepId: "s1",
				notes: [noteId("Another.")],
				flow: "fixes",
				node: "fix",
			});
		}
		const doubts = Object.fromEntries(
			(await list()).map((note) => [note.text, note.doubt]),
		);
		expect(doubts).toEqual({
			"Stranded.": "stranded",
			"Left out.": "left-out",
			"Unused.": "unused",
		});
	});

	test("a project with no kept note has none, and the log is not read", async () => {
		const { ports, list } = await setup({});
		const read = { ...ports.noteUses, uses: () => Promise.reject("read") };
		expect(
			await listKeptLearnings({ ...ports, noteUses: read })(NIGHT_SHIFT, {
				spaceId: "space-1",
				projectId: "p1",
			}),
		).toEqual([]);
		expect(await list()).toEqual([]);
	});

	test("only a Member of the Space lists the kept notes", async () => {
		const ports = await keptPorts();
		ports.flows.sources.set("p1", PROJECT_FLOWS);
		expect(
			await ports.access.whoMay("space-1", (actor) =>
				listKeptLearnings(ports)(actor, {
					spaceId: "space-1",
					projectId: "p1",
				}),
			),
		).toEqual(allowing("viewer", "member", "admin", "owner"));
	});
});
