import { iso, parseInstant } from "@nightshift/time";
import {
	type LearningScope,
	PROJECT_SCOPE,
	scopeLine,
	scopeOfLine,
} from "../layout";

const NOTE_START = "- ";
const TITLE_START = "# Learnings of run ";
const INTRO_START = "What the agents of run ";
const INTRO_END = " proposed to learn about this project";
const RUN_INTRO_START = "What Night Shift learned from run ";

export type NoteChange = { kind: "replaces" | "retires"; id: string };

const NOTE_ID = "[0-9a-f]{16}";
const NOTE_ID_NAME = new RegExp(`^${NOTE_ID}$`);

const REPLACES_START = "  Replaces the kept note ";
const RETIRES_START = "  Retires the kept note ";

const CHANGE_LINE = new RegExp(
	`^  (Replaces|Retires) the kept note (${NOTE_ID})\\.\\s*$`,
);

export function isKeptNoteId(id: string): boolean {
	return NOTE_ID_NAME.test(id);
}

function changeLine(change: NoteChange): string {
	if (!isKeptNoteId(change.id)) {
		throw new Error("This is not the id of a kept note.");
	}
	const start = change.kind === "replaces" ? REPLACES_START : RETIRES_START;
	return `${start}${change.id}.`;
}

function changeOfLine(line: string): NoteChange | null {
	const found = CHANGE_LINE.exec(line);
	if (!found?.[2]) return null;
	return {
		kind: found[1] === "Replaces" ? "replaces" : "retires",
		id: found[2],
	};
}

export function learningNotes(notes: readonly string[]): string[] {
	return notes
		.map((note) => note.replace(/\s+/g, " ").trim())
		.filter((note) => note !== "");
}

export type ProposedNote = {
	text: string;
	scope?: LearningScope;
	change?: NoteChange;
};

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

export function parseLearnings(text: string): string[] {
	return parseLearningNotes(text).map((note) => note.text);
}

const PERSON_MARK = /^\s+(Told|Kept) by (.+) on (\d{4}-\d{2}-\d{2})\.\s*$/;

const RETIRED_MARK = /^\s+Retired by (.+) on (\d{4}-\d{2}-\d{2})\.\s*$/;
const REPLACED_LINE = "  Replaced by a newer note.";

function dayStart(day: string): number | null {
	const at = parseInstant(`${day}T00:00:00Z`);
	return Number.isNaN(at) ? null : at;
}

const nameOf = (name: string) => name.replace(/\s+/g, " ").trim() || "a person";

export type LearningNote = {
	text: string;
	at: number | null;
	by: string | null;
	how: "told" | "kept" | null;
	scope: LearningScope;
	change: NoteChange | null;
	retired: { by: string; at: number | null; replaced: boolean } | null;
};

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

function isNoteLine(line: string): boolean {
	return (
		line.startsWith(NOTE_START) && line.slice(NOTE_START.length).trim() !== ""
	);
}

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

const isRetiredLine = (line: string) =>
	RETIRED_MARK.test(line) || line.trimEnd() === REPLACED_LINE;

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

export function restoredNote(lines: readonly string[]): string[] {
	return lines.filter((line, i) => i === 0 || !isRetiredLine(line));
}

export function learningPreface(text: string): string {
	const lines = text.split("\n");
	const first = lines.findIndex(isNoteLine);
	return lines
		.slice(0, first === -1 ? lines.length : first)
		.join("\n")
		.trimEnd();
}

const TOLD_HEADER =
	"# Learnings people told\n\nWhat a person of this Space told agents about this project.";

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

const RUN_ID_AWK = "[A-Za-z0-9_-]+";

const GATE_REPLACES_LINE =
	"  This note replaces a note you kept. Keep here leaves it waiting. Decide it on the Knowledge page.";
const GATE_RETIRES_LINE =
	"  This is a reason to retire a note you kept. Keep here leaves it waiting. Decide it on the Knowledge page.";

export const LEARNINGS_GATE_TEXT_AWK = String.raw`BEGIN { ORS = "" }
/^[ \t\r]*$/ { next }
/^${TITLE_START}${RUN_ID_AWK}\r?$/ { next }
/^${INTRO_START}${RUN_ID_AWK}${INTRO_END}\.\r?$/ { next }
/^${RUN_INTRO_START}${RUN_ID_AWK}\.\r?$/ { next }
/^${REPLACES_START}[0-9a-f]+\.\r?$/ { print "${GATE_REPLACES_LINE}\\n"; next }
/^${RETIRES_START}[0-9a-f]+\.\r?$/ { print "${GATE_RETIRES_LINE}\\n"; next }
{ gsub(/\\/, "&&"); gsub(/"/, "\\\""); gsub(/\t/, " "); gsub(/\r/, ""); print $0 "\\n" }`;

export const LEARNING_MODES = ["off", "ask", "auto"] as const;

export type LearningMode = (typeof LEARNING_MODES)[number];

export const DEFAULT_LEARNING_MODE: LearningMode = "auto";

export function learningModeOf(value: unknown): LearningMode {
	return LEARNING_MODES.find((mode) => mode === value) ?? DEFAULT_LEARNING_MODE;
}
