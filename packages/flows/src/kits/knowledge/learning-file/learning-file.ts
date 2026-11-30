import { iso, parseInstant } from "@nightshift/time";
import {
	type LearningScope,
	PROJECT_SCOPE,
	scopeLine,
	scopeOfLine,
} from "../layout";

/**
 * The text of a proposed learning's file: Night Shift's header, then one
 * note per `- ` line. It is in `flows` because every layer that holds notes
 * must agree on it: the report of an agent (`agents`), the file (`engine`),
 * the transcript (`apps/web`) and the shell of the review kit.
 *
 * These words are on the disk of every Device and in the accepted learnings
 * agents read. Old files keep them, so a change here must still read those.
 */

/** What makes a line of the file a note. */
const NOTE_START = "- ";
/** The header's first line, before the start of the run's id. */
const TITLE_START = "# Learnings of run ";
/** The header's second line, around the run's id. */
const INTRO_START = "What the agents of run ";
const INTRO_END = " proposed to learn about this project";
/**
 * The second line of a run's own file (`<runId>.md`), before the run's id:
 * Night Shift looked back at the run when it ended (the Learner, ADR 37).
 */
const RUN_INTRO_START = "What Night Shift learned from run ";

/**
 * A change to a kept note that a note that waits proposes (ADR 48). The
 * Learner proposes one when a run contradicts a kept note, or says it
 * better. A person decides: nothing changes a kept note by itself.
 *
 * The note that waits has the change on a line under it (`changeLine`).
 * The line does not start with `- `, so no reader counts it as a note.
 *
 * | Change     | The `- ` line          | The line under it                       |
 * | ---------- | ---------------------- | --------------------------------------- |
 * | `replaces` | the new note           | `  Replaces the kept note <id>.`        |
 * | `retires`  | one sentence: why      | `  Retires the kept note <id>.`         |
 *
 * `<id>` is the id of the kept note: the first 16 hex characters of the
 * SHA-256 of its words (ADR 46). These words are on the disk of every
 * Device, in the Space's document and in the shell of the review kit
 * (`KEEP_LEARNING_FILE_SHELL` of the layout has their second form).
 * `learning-file.test.ts` pins them.
 */
export type NoteChange = { kind: "replaces" | "retires"; id: string };

/** The id of a kept note, as a pattern. */
const NOTE_ID = "[0-9a-f]{16}";
const NOTE_ID_NAME = new RegExp(`^${NOTE_ID}$`);

const REPLACES_START = "  Replaces the kept note ";
const RETIRES_START = "  Retires the kept note ";

const CHANGE_LINE = new RegExp(
	`^  (Replaces|Retires) the kept note (${NOTE_ID})\\.\\s*$`,
);

/** Whether a text has the form of a kept note's id. */
export function isKeptNoteId(id: string): boolean {
	return NOTE_ID_NAME.test(id);
}

/** The line under a note that waits, which says the kept note it replaces or retires. */
function changeLine(change: NoteChange): string {
	if (!isKeptNoteId(change.id)) {
		throw new Error("This is not the id of a kept note.");
	}
	const start = change.kind === "replaces" ? REPLACES_START : RETIRES_START;
	return `${start}${change.id}.`;
}

/** The change a line says (`changeLine`), or null: the line is no change line. */
function changeOfLine(line: string): NoteChange | null {
	const found = CHANGE_LINE.exec(line);
	if (!found?.[2]) return null;
	return {
		kind: found[1] === "Replaces" ? "replaces" : "retires",
		id: found[2],
	};
}

/**
 * The notes as they are kept: each on one line and trimmed, the empty ones
 * left out. A report of an agent also limits how many notes it carries, and
 * how long each is (`step-report.ts` of `agents`). That is a limit of one
 * report, not of the file: a step can report twice, and a Command writes its
 * own file.
 */
export function learningNotes(notes: readonly string[]): string[] {
	return notes
		.map((note) => note.replace(/\s+/g, " ").trim())
		.filter((note) => note !== "");
}

/**
 * A note someone proposes, and the scope it is proposed for. No scope: the
 * project. `change`: the kept note it replaces or retires (ADR 48). The
 * text of a note that retires one says why.
 */
export type ProposedNote = {
	text: string;
	scope?: LearningScope;
	change?: NoteChange;
};

/**
 * What to add to a file for these notes: the header when the file is new,
 * then one line per note, and under it the line of its scope when that is
 * not the project (`scopeLine`), then the line of its change when it has
 * one (`changeLine`). Empty when no note is left to keep. `by`:
 * who proposed them. `agents` (the default): the agents of a run's step,
 * in the step's file. `run`: Night Shift, when it looked back at the run,
 * in the run's own file.
 */
export function formatLearnings(
	notes: readonly (string | ProposedNote)[],
	file: { runId: string; isNew: boolean; by?: "agents" | "run" },
): string {
	const lines = notes.flatMap((note) => {
		const of: ProposedNote = typeof note === "string" ? { text: note } : note;
		const [line] = learningNotes([of.text]);
		if (line === undefined) return [];
		const under = [
			scopeLine(of.scope ?? PROJECT_SCOPE),
			of.change ? changeLine(of.change) : "",
		].filter((each) => each !== "");
		return [[`${NOTE_START}${line}`, ...under].join("\n")];
	});
	if (lines.length === 0) return "";
	const { runId, isNew } = file;
	const intro =
		file.by === "run"
			? `${RUN_INTRO_START}${runId}.`
			: `${INTRO_START}${runId}${INTRO_END}.`;
	const head = isNew
		? `${TITLE_START}${runId.slice(0, 8)}\n\n${intro}\n\n`
		: "";
	return `${head}${lines.join("\n")}\n`;
}

/** The notes of a file, in order: the text of each `- ` line that has any. */
export function parseLearnings(text: string): string[] {
	return parseLearningNotes(text).map((note) => note.text);
}

/**
 * The line under a note a person decided on (`formatPersonNote`): who, and
 * the day.
 */
const PERSON_MARK = /^\s+(Told|Kept) by (.+) on (\d{4}-\d{2}-\d{2})\.\s*$/;

/** The line under a note a person retired (`retiredNote`): who, and the day. */
const RETIRED_MARK = /^\s+Retired by (.+) on (\d{4}-\d{2}-\d{2})\.\s*$/;
/** The line under that one, when a newer note took the note's place. */
const REPLACED_LINE = "  Replaced by a newer note.";

/** The start of a day (`2026-11-16`) in UTC as epoch ms, or null: it is no day. */
function dayStart(day: string): number | null {
	const at = parseInstant(`${day}T00:00:00Z`);
	return Number.isNaN(at) ? null : at;
}

/** A person's name as a line of a file says it. */
const nameOf = (name: string) => name.replace(/\s+/g, " ").trim() || "a person";

/** One note of a file, with what the lines under it say. */
export type LearningNote = {
	text: string;
	/** The day a person told or kept it: epoch ms, the start of that day in UTC. Null: no line says. */
	at: number | null;
	/** Who told or kept it. Null: no line says. */
	by: string | null;
	/** Whether that person wrote it (`told`) or kept what was proposed (`kept`). Null: no line says. */
	how: "told" | "kept" | null;
	/** The scope it is proposed for (`scopeLine`). The project when no line says. */
	scope: LearningScope;
	/** The kept note it proposes to replace or retire (`changeLine`). Null: it is a new note. */
	change: NoteChange | null;
	/**
	 * Who retired it, the day (epoch ms, the start of that day in UTC), and
	 * whether a newer note took its place (`retiredNote`). Null: no line says.
	 */
	retired: { by: string; at: number | null; replaced: boolean } | null;
};

/**
 * The notes of a file, in order, each with what the lines under it say,
 * up to the next note: who decided on it and when (`formatPersonNote`),
 * the scope it is proposed for (`scopeLine`), the kept note it changes
 * (`changeLine`) and who retired it (`retiredNote`). A file a flow kept
 * whole has no such lines.
 */
export function parseLearningNotes(text: string): LearningNote[] {
	const notes: LearningNote[] = [];
	let note: LearningNote | undefined;
	for (const line of text.split("\n")) {
		if (isNoteLine(line)) {
			note = {
				text: line.slice(NOTE_START.length).trim(),
				at: null,
				by: null,
				how: null,
				scope: PROJECT_SCOPE,
				change: null,
				retired: null,
			};
			notes.push(note);
			continue;
		}
		if (!note) continue;
		const mark = PERSON_MARK.exec(line);
		if (mark?.[1] && mark[2] && mark[3]) {
			note.how = mark[1] === "Told" ? "told" : "kept";
			note.by = mark[2];
			note.at = dayStart(mark[3]);
			continue;
		}
		const retired = RETIRED_MARK.exec(line);
		if (retired?.[1] && retired[2]) {
			note.retired = {
				by: retired[1],
				at: dayStart(retired[2]),
				replaced: false,
			};
			continue;
		}
		if (note.retired && line.trimEnd() === REPLACED_LINE) {
			note.retired.replaced = true;
			continue;
		}
		note.scope = scopeOfLine(line) ?? note.scope;
		note.change = changeOfLine(line) ?? note.change;
	}
	return notes;
}

/** Whether a line of a file is a note: what `parseLearnings` reads. */
function isNoteLine(line: string): boolean {
	return (
		line.startsWith(NOTE_START) && line.slice(NOTE_START.length).trim() !== ""
	);
}

/**
 * The file without its note at `index` (in the order of `parseLearnings`)
 * and without the lines of that note's scope and change, and how many
 * notes it has left. Every other line stays as it was. Null: the file has no note at
 * that index.
 */
export function withoutNote(
	text: string,
	index: number,
): { text: string; notes: number } | null {
	const lines = text.split("\n");
	let at = -1;
	let line = -1;
	for (const [i, candidate] of lines.entries()) {
		if (!isNoteLine(candidate)) continue;
		at++;
		if (at === index) line = i;
	}
	if (line === -1) return null;
	let under = 0;
	for (;;) {
		const next = lines[line + 1 + under] ?? "";
		if (!scopeOfLine(next) && !changeOfLine(next)) break;
		under++;
	}
	lines.splice(line, 1 + under);
	return { text: lines.join("\n"), notes: at };
}

/**
 * One note of a kept file with the lines under it, taken out of the file:
 * the note at `index` (in the order of `parseLearnings`), each line under
 * it that starts with a space (who kept it, who retired it), and the file
 * without them. So a note moves between files with what the lines under
 * it say (ADR 48). Null: the file has no note at that index.
 */
export function takeNote(
	text: string,
	index: number,
): { lines: string[]; rest: { text: string; notes: number } } | null {
	const lines = text.split("\n");
	let at = -1;
	let line = -1;
	for (const [i, candidate] of lines.entries()) {
		if (!isNoteLine(candidate)) continue;
		at++;
		if (at === index) line = i;
	}
	if (line === -1) return null;
	let under = 0;
	while (/^\s+\S/.test(lines[line + 1 + under] ?? "")) under++;
	const taken = lines.splice(line, 1 + under);
	return { lines: taken, rest: { text: lines.join("\n"), notes: at } };
}

/** Whether a line under a note says who retired it, or that a newer note took its place. */
const isRetiredLine = (line: string) =>
	RETIRED_MARK.test(line) || line.trimEnd() === REPLACED_LINE;

/**
 * The lines of a note (`takeNote`) as `learnings/retired/` keeps them:
 * under them a line that says who retired it and when, and one more when
 * a newer note took its place. Lines of an earlier retire go first.
 */
export function retiredNote(
	lines: readonly string[],
	mark: { by: string; at: number; replaced: boolean },
): string[] {
	const day = iso(mark.at).slice(0, 10);
	return [
		...restoredNote(lines),
		`  Retired by ${nameOf(mark.by)} on ${day}.`,
		...(mark.replaced ? [REPLACED_LINE] : []),
	];
}

/** The lines of a retired note as `learnings/accepted/` keeps them again: without the lines of its retire. */
export function restoredNote(lines: readonly string[]): string[] {
	return lines.filter((line, i) => i === 0 || !isRetiredLine(line));
}

/**
 * The lines of a file before its first note, without the blank lines at
 * their end: Night Shift's header, or what a Command wrote above its notes.
 * Empty when the file starts with a note.
 */
export function learningPreface(text: string): string {
	const lines = text.split("\n");
	const first = lines.findIndex(isNoteLine);
	return lines
		.slice(0, first === -1 ? lines.length : first)
		.join("\n")
		.trimEnd();
}

/** The header of the file that keeps the notes one person told. */
const TOLD_HEADER =
	"# Learnings people told\n\nWhat a person of this Space told agents about this project.";

/**
 * One note a person decided on, as `learnings/accepted/` keeps it: the note
 * on its `- ` line, then a line that says who and when. `told`: the person
 * wrote it. `kept`: an agent or Night Shift proposed it, and the person
 * kept it. The second line does not start with `- `, so no reader counts it
 * as a note, and Markdown shows it under its note. `isNew`: the file is new,
 * so the text starts with a header: the told one, else `preface` (the
 * proposed file's, `learningPreface`). Empty when the note is.
 */
export function formatPersonNote(
	note: string,
	mark: { how: "told" | "kept"; by: string; at: number },
	file: { isNew: boolean; preface?: string },
): string {
	const [line] = learningNotes([note]);
	if (line === undefined) return "";
	const who = nameOf(mark.by);
	const day = iso(mark.at).slice(0, 10);
	const head = !file.isNew
		? ""
		: mark.how === "told"
			? `${TOLD_HEADER}\n\n`
			: file.preface
				? `${file.preface}\n\n`
				: "";
	const how = mark.how === "told" ? "Told" : "Kept";
	return `${head}${NOTE_START}${line}\n  ${how} by ${who} on ${day}.\n`;
}

/** An id of a run, in the shell's awk. `layout.ts` holds the rule for a name. */
const RUN_ID_AWK = "[A-Za-z0-9_-]+";

/**
 * What the review kit's Gate says under a note that changes a kept note,
 * in place of the line with that note's id (ADR 48). The kit changes no
 * kept note: its Keep leaves such a note to wait, and the person decides
 * it on the Knowledge page. No quote and no backslash: the words go into
 * the shell and into JSON as they are.
 */
const GATE_REPLACES_LINE =
	"  This note replaces a note you kept. Keep here leaves it waiting. Decide it on the Knowledge page.";
const GATE_RETIRES_LINE =
	"  This is a reason to retire a note you kept. Keep here leaves it waiting. Decide it on the Knowledge page.";

/**
 * An awk program for the review kit's Gate: the text of the files as one JSON
 * string, without Night Shift's own header and blank lines. Each other line
 * stays, not only the notes. A Command can write its own file, and Keep adds
 * all of it to what agents read, so the Gate must not hide its text. The
 * header cannot hide any: its lines match only with one word for the run.
 * A line that names a kept note by its id says in words what the note does.
 *
 * Backslashes and quotes are escaped, tabs are spaces, lines are joined with
 * `\n`: JSON without jq. A backslash doubles through "&&" because what a
 * written "\\\\" gives in a replacement differs between awk programs.
 */
export const LEARNINGS_GATE_TEXT_AWK = String.raw`BEGIN { ORS = "" }
/^[ \t\r]*$/ { next }
/^${TITLE_START}${RUN_ID_AWK}\r?$/ { next }
/^${INTRO_START}${RUN_ID_AWK}${INTRO_END}\.\r?$/ { next }
/^${RUN_INTRO_START}${RUN_ID_AWK}\.\r?$/ { next }
/^${REPLACES_START}[0-9a-f]+\.\r?$/ { print "${GATE_REPLACES_LINE}\\n"; next }
/^${RETIRES_START}[0-9a-f]+\.\r?$/ { print "${GATE_RETIRES_LINE}\\n"; next }
{ gsub(/\\/, "&&"); gsub(/"/, "\\\""); gsub(/\t/, " "); gsub(/\r/, ""); print $0 "\\n" }`;
