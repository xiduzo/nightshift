import { describe, expect, test } from "bun:test";
import { parseInstant } from "@nightshift/time";
import {
	formatLearnings,
	formatPersonNote,
	isKeptNoteId,
	keptTrialNote,
	learningModeOf,
	learningNotes,
	learningPreface,
	noteOrigin,
	parseLearningNotes,
	parseLearnings,
	restoredNote,
	retiredNote,
	takeNote,
	trialNote,
	withoutNote,
} from "./learning-file";

const NOTES = [
	"Use bun.",
	"  Tests  run\n with\tbun test.\r\n",
	"- Starts with a dash.",
	"# Looks like a title",
	"What the agents of run x proposed to learn about this project.",
	'Quotes " and \\ stay.',
	" Odd spaces ",
];

describe("the notes of a file", () => {
	test("are each on one line and trimmed, the empty ones left out", () => {
		expect(learningNotes(["  One\n two ", "", " \t\n", "Three."])).toEqual([
			"One two",
			"Three.",
		]);
	});

	test("read back as they were kept, for any note", () => {
		const text = formatLearnings(NOTES, { runId: "run-1", isNew: true });
		expect(parseLearnings(text)).toEqual(learningNotes(NOTES));
	});

	test("read back the same when a step adds to its file", () => {
		const first = formatLearnings(["One."], { runId: "run-1", isNew: true });
		const later = formatLearnings(["Two."], { runId: "run-1", isNew: false });
		expect(later).toBe("- Two.\n");
		expect(parseLearnings(`${first}${later}`)).toEqual(["One.", "Two."]);
	});

	test("are none in a line with only the mark, in the header and in other text", () => {
		expect(
			parseLearnings(
				"# Learnings of run run-1\n\n- \n-  \n-no space\nProse.\n- One.\r\n",
			),
		).toEqual(["One."]);
	});
});

describe("a new file", () => {
	test("starts with Night Shift's header, with the run's id in short and whole", () => {
		expect(
			formatLearnings(["One."], { runId: "0123456789", isNew: true }),
		).toBe(
			"# Learnings of run 01234567\n\nWhat the agents of run 0123456789 proposed to learn about this project.\n\n- One.\n",
		);
	});

	test("of a run's own says Night Shift learned it from the run", () => {
		const text = formatLearnings(["One."], {
			runId: "0123456789",
			isNew: true,
			by: "run",
		});
		expect(text).toBe(
			"# Learnings of run 01234567\n\nWhat Night Shift learned from run 0123456789.\n\n- One.\n",
		);
		expect(parseLearnings(text)).toEqual(["One."]);
	});

	test("is nothing without a note to keep", () => {
		expect(formatLearnings([" ", "\n"], { runId: "r", isNew: true })).toBe("");
	});
});

describe("one note out of a file", () => {
	const file =
		"# Learnings of run run-1\n\nWhat the agents of run run-1 proposed to learn about this project.\n\n- One.\n- \nProse.\n- Two.\n- Three.\n";

	test("takes out only that note's line, counted as the notes are read", () => {
		const left = withoutNote(file, 1);
		expect(left).toEqual({
			text: "# Learnings of run run-1\n\nWhat the agents of run run-1 proposed to learn about this project.\n\n- One.\n- \nProse.\n- Three.\n",
			notes: 2,
		});
		expect(parseLearnings(left?.text ?? "")).toEqual(["One.", "Three."]);
	});

	test("says when no note is left, and when there is no such note", () => {
		expect(withoutNote("- Only.\n", 0)).toEqual({ text: "", notes: 0 });
		expect(withoutNote(file, 3)).toBeNull();
		expect(withoutNote(file, -1)).toBeNull();
	});

	test("keeps the lines above the first note as its preface", () => {
		expect(learningPreface(file)).toBe(
			"# Learnings of run run-1\n\nWhat the agents of run run-1 proposed to learn about this project.",
		);
		expect(learningPreface("- One.\n")).toBe("");
	});
});

describe("a note a person decided on", () => {
	const at = parseInstant("2026-11-16T21:30:00Z");

	test("says who told it and when, on a line no reader counts as a note", () => {
		const text = formatPersonNote(
			"  Deploys \n wait for two people. ",
			{ how: "told", by: "Ada  Lovelace", at },
			{ isNew: true },
		);
		expect(text).toBe(
			"# Learnings people told\n\nWhat a person of this Space told agents about this project.\n\n- Deploys wait for two people.\n  Told by Ada Lovelace on 2026-11-16.\n",
		);
		expect(parseLearnings(text)).toEqual(["Deploys wait for two people."]);
	});

	test("reads back with its day, and a note with no such line has none", () => {
		const mark = { how: "kept" as const, by: "Ada on call", at };
		const text = `${formatPersonNote("One.", mark, { isNew: true })}- Two.\n${formatPersonNote("Three.", { ...mark, how: "told", at: at + 86_400_000 }, { isNew: false })}`;
		const rest = {
			scope: { kind: "project" } as const,
			change: null,
			retired: null,
			trialSince: null,
			waits: null,
		};
		expect(parseLearningNotes(text)).toEqual([
			{
				text: "One.",
				at: parseInstant("2026-11-16T00:00:00Z"),
				by: "Ada on call",
				how: "kept",
				...rest,
			},
			{ text: "Two.", at: null, by: null, how: null, ...rest },
			{
				text: "Three.",
				at: parseInstant("2026-11-17T00:00:00Z"),
				by: "Ada on call",
				how: "told",
				...rest,
			},
		]);
	});

	test("kept, it starts a new file with the proposal's preface", () => {
		const mark = { how: "kept" as const, by: "Ada", at };
		expect(
			formatPersonNote("One.", mark, {
				isNew: true,
				preface: "# Learnings of run r",
			}),
		).toBe("# Learnings of run r\n\n- One.\n  Kept by Ada on 2026-11-16.\n");
		expect(
			formatPersonNote("One.", mark, { isNew: false, preface: "# X" }),
		).toBe("- One.\n  Kept by Ada on 2026-11-16.\n");
		expect(
			formatPersonNote("One.", { ...mark, by: " " }, { isNew: false }),
		).toBe("- One.\n  Kept by a person on 2026-11-16.\n");
	});

	test("is nothing without a note", () => {
		expect(
			formatPersonNote(" \n", { how: "told", by: "Ada", at }, { isNew: true }),
		).toBe("");
	});
});

describe("the scope a note is proposed for", () => {
	const flow = { kind: "flow", flow: "nightly" } as const;
	const node = { kind: "node", flow: "nightly", node: "review/fix" } as const;
	const text = formatLearnings(
		[
			"Of the project.",
			{ text: "Of the flow.", scope: flow },
			{ text: "Of the node.", scope: node },
		],
		{ runId: "run-1", isNew: true },
	);

	test("is a line under the note that no reader counts as a note, and the project has none", () => {
		expect(text).toBe(
			"# Learnings of run run-1\n\nWhat the agents of run run-1 proposed to learn about this project.\n\n- Of the project.\n- Of the flow.\n  For the flow nightly.\n- Of the node.\n  For the node review/fix of the flow nightly.\n",
		);
		expect(parseLearnings(text)).toEqual([
			"Of the project.",
			"Of the flow.",
			"Of the node.",
		]);
		expect(parseLearningNotes(text).map((note) => note.scope)).toEqual([
			{ kind: "project" },
			flow,
			node,
		]);
	});

	test("goes with its note when the note leaves the file", () => {
		const left = withoutNote(text, 1);
		expect(left?.notes).toBe(2);
		expect(parseLearningNotes(left?.text ?? "")).toMatchObject([
			{ text: "Of the project.", scope: { kind: "project" } },
			{ text: "Of the node.", scope: node },
		]);
		expect(left?.text).not.toContain("For the flow nightly.");
	});
});

describe("a change to a kept note that a note proposes", () => {
	const id = "0123456789abcdef";
	const flow = { kind: "flow", flow: "nightly" } as const;
	const text = formatLearnings(
		[
			{ text: "Better.", scope: flow, change: { kind: "replaces", id } },
			{ text: "The server moved.", change: { kind: "retires", id } },
			"New.",
		],
		{ runId: "run-1", isNew: false, by: "run" },
	);

	test("is a line under the note, after the line of its scope", () => {
		expect(text).toBe(
			"- Better.\n  For the flow nightly.\n  Replaces the kept note 0123456789abcdef.\n- The server moved.\n  Retires the kept note 0123456789abcdef.\n- New.\n",
		);
		expect(parseLearningNotes(text)).toMatchObject([
			{ text: "Better.", scope: flow, change: { kind: "replaces", id } },
			{ text: "The server moved.", change: { kind: "retires", id } },
			{ text: "New.", change: null },
		]);
	});

	test("no other line under a note is a change, and only the id of a kept note is one", () => {
		for (const line of [
			"",
			"Retires the kept note 0123456789abcdef.",
			"  Retires the kept note 0123.",
			"  Retires the kept note 0123456789ABCDEF.",
			"  Retires the kept note 0123456789abcdef",
			"  Kept by Ada on 2026-11-16.",
		]) {
			expect(parseLearningNotes(`- One.\n${line}\n`)).toMatchObject([
				{ text: "One.", change: null },
			]);
		}
		expect(isKeptNoteId(id)).toBe(true);
		expect(isKeptNoteId("../x")).toBe(false);
		expect(() =>
			formatLearnings(
				[{ text: "One.", change: { kind: "retires", id: "../x" } }],
				{
					runId: "run-1",
					isNew: false,
				},
			),
		).toThrow();
	});

	test("goes with its note when the note leaves the file", () => {
		expect(withoutNote(text, 0)?.text).toBe(
			"- The server moved.\n  Retires the kept note 0123456789abcdef.\n- New.\n",
		);
		expect(withoutNote(text, 1)?.text).not.toContain("Retires");
	});
});

describe("a kept note that a person retires", () => {
	const at = parseInstant("2026-11-16T21:30:00Z");
	const kept = `# Learnings people told\n\n${formatPersonNote("One.", { how: "told", by: "Ada", at }, { isNew: false })}- Two.\n`;

	test("leaves its file with the lines under it", () => {
		const taken = takeNote(kept, 0);
		expect(taken?.lines).toEqual(["- One.", "  Told by Ada on 2026-11-16."]);
		expect(taken?.rest).toEqual({
			text: "# Learnings people told\n\n- Two.\n",
			notes: 1,
		});
		expect(takeNote(kept, 1)?.lines).toEqual(["- Two."]);
		expect(takeNote(kept, 2)).toBeNull();
	});

	test("says who retired it and when, and reads back", () => {
		const lines = retiredNote(takeNote(kept, 0)?.lines ?? [], {
			by: " Ben ",
			at: at + 86_400_000,
			replaced: true,
		});
		expect(lines).toEqual([
			"- One.",
			"  Told by Ada on 2026-11-16.",
			"  Retired by Ben on 2026-11-17.",
			"  Replaced by a newer note.",
		]);
		expect(parseLearningNotes(lines.join("\n"))).toMatchObject([
			{
				text: "One.",
				by: "Ada",
				how: "told",
				retired: {
					by: "Ben",
					at: parseInstant("2026-11-17T00:00:00Z"),
					replaced: true,
				},
			},
		]);
		expect(parseLearnings(lines.join("\n"))).toEqual(["One."]);
	});

	test("restored, it is as it was kept", () => {
		const taken = takeNote(kept, 0)?.lines ?? [];
		const retired = retiredNote(taken, { by: "Ben", at, replaced: false });
		expect(retired).toHaveLength(3);
		expect(restoredNote(retired)).toEqual(taken);
		expect(retiredNote(retired, { by: "Cy", at, replaced: false })).toEqual([
			...taken,
			"  Retired by Cy on 2026-11-16.",
		]);
	});
});

describe("a note on trial", () => {
	const at = parseInstant("2026-11-30T10:00:00Z");
	const old = "0123456789abcdef";

	test("says since when, and the kept note it replaces, and reads back", () => {
		const text = trialNote(
			" The import  needs the VPN. ",
			{ at, replaces: old },
			{ isNew: true, preface: "# Learnings of run r1" },
		);
		expect(text).toBe(
			`# Learnings of run r1\n\n- The import needs the VPN.\n  On trial since 2026-11-30.\n  Replaces the kept note ${old}.\n`,
		);
		expect(parseLearningNotes(text)).toMatchObject([
			{
				text: "The import needs the VPN.",
				trialSince: parseInstant("2026-11-30T00:00:00Z"),
				change: { kind: "replaces", id: old },
				how: null,
			},
		]);
		expect(trialNote(" ", { at }, { isNew: true })).toBe("");
		expect(trialNote("One.", { at }, { isNew: false })).toBe(
			"- One.\n  On trial since 2026-11-30.\n",
		);
	});

	test("kept, it has who kept it and no line of the trial", () => {
		const text = trialNote("One.", { at, replaces: old }, { isNew: false });
		const lines = takeNote(text, 0)?.lines ?? [];
		expect(keptTrialNote(lines, { by: "Night Shift", at })).toEqual([
			"- One.",
			"  Kept by Night Shift on 2026-11-30.",
		]);
	});

	test("retired, it says why in one sentence, and a restore keeps it without those lines", () => {
		const text = trialNote("One.", { at, replaces: old }, { isNew: false });
		const lines = takeNote(text, 0)?.lines ?? [];
		const retired = retiredNote(lines, {
			by: "Night Shift",
			at,
			replaced: false,
			reason: "Steps reported it wrong.",
		});
		expect(retired).toEqual([
			"- One.",
			"  Retired by Night Shift on 2026-11-30.",
			"  Steps reported it wrong.",
		]);
		expect(parseLearningNotes(retired.join("\n"))).toMatchObject([
			{
				trialSince: null,
				change: null,
				retired: {
					by: "Night Shift",
					replaced: false,
					reason: "Steps reported it wrong.",
				},
			},
		]);
		expect(restoredNote(retired)).toEqual(["- One."]);
	});
});

describe("a note that waits in the mode auto", () => {
	test("says why on a line under it, and goes with that line", () => {
		const text = formatLearnings(
			[
				{ text: "One.", waits: "outside-text" },
				{
					text: "Two.",
					scope: { kind: "flow", flow: "nightly" },
					waits: "told-note",
				},
				"Three.",
			],
			{ runId: "r1", isNew: false },
		);
		expect(text).toBe(
			"- One.\n  Waits for a person: the run read text from outside.\n- Two.\n  For the flow nightly.\n  Waits for a person: it changes a note that a person told.\n- Three.\n",
		);
		expect(parseLearningNotes(text).map((note) => note.waits)).toEqual([
			"outside-text",
			"told-note",
			null,
		]);
		expect(withoutNote(text, 1)?.text).toBe(
			"- One.\n  Waits for a person: the run read text from outside.\n- Three.\n",
		);
	});
});

describe("the origin of a note", () => {
	test("is told in a person's file or with their line, and learned in any other", () => {
		expect(noteOrigin({ how: "told" }, "learnings/accepted/a.md")).toBe("told");
		expect(
			noteOrigin({ how: null }, "learnings/accepted/flows/f/told-ada.md"),
		).toBe("told");
		expect(noteOrigin({ how: "kept" }, "learnings/accepted/r1.s1.md")).toBe(
			"learned",
		);
		expect(noteOrigin({ how: null }, "learnings/trial/r1.md")).toBe("learned");
	});
});

describe("the mode of a project", () => {
	test("is auto for a value that is no mode", () => {
		expect(
			["off", "ask", "auto", undefined, true, "on"].map(learningModeOf),
		).toEqual(["off", "ask", "auto", "auto", "auto", "auto"]);
	});
});
