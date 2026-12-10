import { describe, expect, test } from "bun:test";
import { noteId } from "../../../contract";
import { DAY, judgePorts, NOW, PROJECT_FLOWS } from "../test-support";
import { tidyNotes } from "./tidy-notes";

const FLOW = { kind: "flow", flow: "nightly" } as const;
const STRANDED = "learnings/accepted/flows/gone/run-0.md";
const UNUSED = "learnings/accepted/flows/nightly/run-0.md";
const TOLD = "learnings/accepted/flows/gone/told-ada.md";
const WAITS = "learnings/proposed/run-9.s1.md";

async function setup() {
	const ports = await judgePorts();
	ports.flows.sources.set("p1", PROJECT_FLOWS);
	await ports.put(
		STRANDED,
		"- Its flow is gone.\n  Kept by Ada on 2023-09-01.\n",
	);
	await ports.put(UNUSED, "- No step ran.\n  Kept by Ada on 2023-09-01.\n");
	await ports.put(TOLD, "- A person told it.\n  Told by Ada on 2023-09-01.\n");
	ports.runs.runs.set("end", {
		id: "end",
		projectId: "p1",
		flowName: "nightly",
		endedAt: NOW,
	});
	const tidy = () =>
		tidyNotes({ ...ports, kept: ports.kept.listKeptLearnings })({
			spaceId: "s1",
			runId: "end",
		});
	return { ports, tidy };
}

describe("tidyNotes", () => {
	test("retires each kept note with a doubt that Night Shift learned, with the reason, and logs it with one count", async () => {
		const { ports, tidy } = await setup();
		expect(await tidy()).toEqual({
			kind: "tidied",
			first: true,
			retired: 2,
			tried: 0,
			waits: 0,
		});
		expect(
			ports.folder.read("p1", "learnings/retired/flows/gone/run-0.md"),
		).toEndWith(
			"  Retired by Night Shift on 2023-11-14.\n  Its flow or its step is gone.\n",
		);
		expect(
			ports.folder.read("p1", "learnings/retired/flows/nightly/run-0.md"),
		).toEndWith("  No step ran where it applies for 30 days.\n");
		expect(ports.folder.read("p1", TOLD)).toContain("- A person told it.");
		expect(ports.runs.noted.map(({ runId, use }) => [runId, use])).toEqual([
			[
				"end",
				{
					kind: "changed",
					note: noteId("Its flow is gone."),
					change: "retired",
					scope: { kind: "flow", flow: "gone" },
					file: "learnings/retired/flows/gone/run-0.md",
					reason: "stranded",
				},
			],
			[
				"end",
				{
					kind: "changed",
					note: noteId("No step ran."),
					change: "retired",
					scope: FLOW,
					file: "learnings/retired/flows/nightly/run-0.md",
					reason: "unused",
				},
			],
			["end", { kind: "tidied", first: true, retired: 2, tried: 0, waits: 0 }],
		]);
	});

	test("a kept note that the limits left out stays until no step got it for 30 days", async () => {
		const { ports, tidy } = await setup();
		const young = "learnings/accepted/flows/nightly/run-1.md";
		const old = "learnings/accepted/flows/nightly/run-2.md";
		const used = "learnings/accepted/flows/nightly/run-3.md";
		await ports.put(young, "- Kept this week.\n  Kept by Ada on 2023-11-11.\n");
		await ports.put(old, "- Never given.\n  Kept by Ada on 2023-09-25.\n");
		await ports.put(used, "- Given last week.\n  Kept by Ada on 2023-09-25.\n");
		const given = (daysAgo: number, notes: string[]) =>
			ports.logged({
				type: "KnowledgeNotesGiven",
				at: NOW - daysAgo * DAY,
				runId: `run-${daysAgo}`,
				stepId: "s1",
				payload: { notes, leftOut: 3, flow: "nightly", node: "check" },
			});
		await given(40, [noteId("Another.")]);
		await given(7, [noteId("Given last week.")]);
		await given(1, [noteId("Another.")]);
		await tidy();
		expect(ports.folder.read("p1", young)).toContain("- Kept this week.");
		expect(ports.folder.read("p1", used)).toContain("- Given last week.");
		expect(
			ports.folder.read("p1", "learnings/retired/flows/nightly/run-2.md"),
		).toEndWith("  No step got it for 30 days.\n");
		expect(
			ports.runs.noted.flatMap(({ use }) =>
				use.kind === "changed" && use.reason === "left-out" ? [use.note] : [],
			),
		).toEqual([noteId("Never given."), noteId("No step ran.")]);
	});

	test("the 30 days of a note start at the first step in its scope after it was kept", async () => {
		const { ports, tidy } = await setup();
		const waited = "learnings/accepted/flows/nightly/run-1.md";
		await ports.put(
			waited,
			"- Its flow ran late.\n  Kept by Ada on 2023-09-25.\n",
		);
		await ports.logged({
			type: "KnowledgeNotesGiven",
			at: NOW - 12 * 60 * 60 * 1000,
			runId: "run-1",
			stepId: "s1",
			payload: {
				notes: [noteId("Another.")],
				leftOut: 3,
				flow: "nightly",
				node: "check",
			},
		});
		await tidy();
		expect(ports.folder.read("p1", waited)).toContain("- Its flow ran late.");
	});

	test("a project with no flow on this computer has no note retired as stranded", async () => {
		const { ports, tidy } = await setup();
		ports.flows.sources.delete("p1");
		expect(await tidy()).toMatchObject({ retired: 0 });
		expect(ports.folder.read("p1", STRANDED)).toBeDefined();
		expect(ports.folder.read("p1", UNUSED)).toBeDefined();
	});

	test("tidies at most once a day for a project", async () => {
		const { ports, tidy } = await setup();
		await ports.logged({
			type: "KnowledgeTidied",
			at: NOW - DAY + 1000,
			payload: { first: true, retired: 0, tried: 0, waits: 0 },
		});
		expect(await tidy()).toBeNull();
		expect(ports.folder.read("p1", STRANDED)).toBeDefined();
		ports.clock.now = NOW + 1000;
		expect(await tidy()).toMatchObject({ first: false, retired: 2 });
	});

	test("a note that a person restored after a retire of Night Shift is not retired again", async () => {
		const { ports, tidy } = await setup();
		await ports.logged({
			type: "KnowledgeNoteChanged",
			at: NOW - 5 * DAY,
			runId: "before",
			payload: {
				note: noteId("Its flow is gone."),
				change: "retired",
				noteScope: { kind: "flow", flow: "gone" },
				file: "learnings/retired/flows/gone/run-0.md",
				reason: "stranded",
			},
		});
		expect(await tidy()).toMatchObject({ retired: 1 });
		expect(ports.folder.read("p1", STRANDED)).toContain("- Its flow is gone.");
	});

	test("a note that Night Shift restored has 30 days before a doubt retires it again", async () => {
		for (const [daysAgo, retired] of [
			[29, 1],
			[31, 2],
		] as const) {
			const { ports, tidy } = await setup();
			await ports.logged({
				type: "KnowledgeNoteChanged",
				at: NOW - daysAgo * DAY,
				runId: "before",
				payload: {
					note: noteId("No step ran."),
					change: "restored",
					noteScope: FLOW,
					file: UNUSED,
					reason: "rule-corrected",
				},
			});
			expect(await tidy()).toMatchObject({ retired });
			expect(ports.folder.read("p1", UNUSED) !== undefined).toBe(retired === 1);
		}
	});

	test("the one-time correction of the notes does not count as the tidy of the day", async () => {
		const { ports, tidy } = await setup();
		await ports.logged({
			type: "KnowledgeTidied",
			at: NOW - 1000,
			payload: {
				first: false,
				retired: 0,
				tried: 0,
				waits: 0,
				restored: 3,
				folded: 1,
			},
		});
		expect(await tidy()).toMatchObject({ first: true, retired: 2 });
	});

	test("a note that waits with no reason goes where the mode auto sends it, and a note with a reason still waits", async () => {
		const { ports, tidy } = await setup();
		const gone = noteId("Gone.");
		await ports.put(
			WAITS,
			`# Learnings of run run-9\n\n- Run make first.\n  For the flow nightly.\n- For all flows.\n  Waits for a person: it is for the full project.\n- Better words.\n  Replaces the kept note ${noteId("No step ran.")}.\n- Of a note that is gone.\n  Replaces the kept note ${gone}.\n`,
		);
		ports.learned.answer = async ({ notes }) => {
			const [first, second] = notes;
			await ports.folder.append(
				"p1",
				WAITS,
				"- Better words.\n  Waits for a person: the run read text from outside.\n",
			);
			return {
				trial: first ? [first] : [],
				proposed: second ? [second] : [],
				changes: [
					{
						kind: "changed",
						note: noteId("Run make first."),
						change: "trial-started",
						scope: FLOW,
						file: "learnings/trial/flows/nightly/run-9.s1.md",
					},
				],
			};
		};
		expect(await tidy()).toMatchObject({ tried: 1, waits: 1 });
		expect(ports.learned.filed).toEqual([
			{
				projectId: "p1",
				step: { runId: "run-9", stepId: "s1" },
				notes: [
					{ text: "Run make first.", scope: FLOW },
					{
						text: "Better words.",
						change: { kind: "replaces", id: noteId("No step ran.") },
					},
				],
				by: "agents",
				readOutside: false,
			},
		]);
		expect(ports.folder.read("p1", WAITS)).toBe(
			`# Learnings of run run-9\n\n- For all flows.\n  Waits for a person: it is for the full project.\n- Of a note that is gone.\n  Replaces the kept note ${gone}.\n- Better words.\n  Waits for a person: the run read text from outside.\n`,
		);
		expect(ports.runs.noted[0]?.use).toMatchObject({ change: "trial-started" });
		expect(ports.sync.holds.slice(0, 2)).toEqual(["hold p1", "done p1"]);
	});

	test("a file with no note left goes", async () => {
		const { ports, tidy } = await setup();
		await ports.put(
			"learnings/proposed/run-9.md",
			"- Run make first.\n  For the flow nightly.\n",
		);
		await tidy();
		expect(
			ports.folder.read("p1", "learnings/proposed/run-9.md"),
		).toBeUndefined();
		expect(ports.learned.filed[0]).toMatchObject({
			step: { runId: "run-9" },
			by: "run",
		});
	});

	test("tidies nothing in the mode ask, and on a computer that does not keep the Space", async () => {
		const { ports, tidy } = await setup();
		ports.learned.modes.set("p1", "ask");
		expect(await tidy()).toBeNull();
		ports.learned.modes.set("p1", "auto");
		ports.keeper.here = false;
		expect(await tidy()).toBeNull();
		expect(ports.folder.read("p1", STRANDED)).toBeDefined();
		expect(ports.runs.noted).toEqual([]);
	});
});
