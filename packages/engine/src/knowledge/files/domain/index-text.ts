import { iso } from "@nightshift/time";
import { type Description, oneLine } from "./describe";
import type { KnowledgeFile } from "./paths";

export type MarkdownHeading = { level: number; text: string };

export type MarkdownRules = {
	isMarkdown(path: string): boolean;
	headings(text: string): MarkdownHeading[];
};

const MAX_OUTLINED_FILES = 100;
const MAX_OUTLINE_HEADINGS = 12;
const MAX_OUTLINE_CHARS = 300;
const MAX_OUTLINE_HEADING = 80;
export const OUTLINE_BYTES = 256 * 1024;
const OUTLINE_SEPARATOR = " · ";

export type WrittenIndex = { mtimeMs: number; text: string };

export function indexIsStale(
	written: WrittenIndex | null,
	files: readonly KnowledgeFile[],
	newest: number,
	intro: string,
): boolean {
	return (
		written === null ||
		newest > written.mtimeMs ||
		!written.text.includes(intro) ||
		!samePaths(indexedPaths(written.text), files)
	);
}

function indexedPaths(text: string): string[] {
	const paths: string[] = [];
	for (const line of text.split("\n")) {
		const match = /^- `([^`]+)`/.exec(line);
		if (match?.[1]) paths.push(match[1]);
	}
	return paths;
}

function samePaths(a: readonly string[], files: readonly KnowledgeFile[]) {
	return a.length === files.length && a.every((p, i) => p === files[i]?.path);
}

export function outlinedPaths(
	files: readonly KnowledgeFile[],
	isMarkdown: (path: string) => boolean,
): Set<string> {
	return new Set(
		files
			.filter((file) => isMarkdown(file.path))
			.sort((a, b) => b.size - a.size)
			.slice(0, MAX_OUTLINED_FILES)
			.map((file) => file.path),
	);
}

export function indexLine(
	file: KnowledgeFile,
	{ title, sentence }: Description,
	outline: string,
): string {
	const day = iso(file.changedAt).slice(0, 10);
	const line = `- \`${file.path}\`: ${title}${sentence ? `. ${sentence}` : ""} (changed ${day})`;
	return outline ? `${line}\n  ${outline}` : line;
}

export function indexText(lines: readonly string[], intro: string): string {
	return [
		"# Knowledge index",
		"",
		intro,
		"",
		...(lines.length > 0 ? lines : ["No files yet."]),
		"",
	].join("\n");
}

export function outlineSource(head: { text: string; size: number }): {
	text: string;
	whole: boolean;
} {
	const whole = head.size <= OUTLINE_BYTES;
	const text = whole
		? head.text
		: head.text.slice(0, head.text.lastIndexOf("\n"));
	return { text: text.replace(/\r\n?/g, "\n"), whole };
}

export function outlineOf(
	headingsOfText: readonly MarkdownHeading[],
	title: string,
	whole: boolean,
): string {
	const all = headingsOfText.map((heading) => ({
		...heading,
		text: oneLine(heading.text),
	}));
	const headings = all[0]?.text === title ? all.slice(1) : all;
	const levels = [...new Set(headings.map((h) => h.level))].sort(
		(a, b) => a - b,
	);
	let shown: typeof headings = [];
	for (const level of levels) {
		const upTo = headings.filter((h) => h.level <= level);
		if (shown.length > 0 && upTo.length > MAX_OUTLINE_HEADINGS) break;
		shown = upTo;
	}
	const kept: string[] = [];
	let chars = 0;
	for (const { text: heading } of shown.slice(0, MAX_OUTLINE_HEADINGS)) {
		const short =
			heading.length > MAX_OUTLINE_HEADING
				? `${heading.slice(0, MAX_OUTLINE_HEADING - 1)}…`
				: heading;
		chars += short.length + OUTLINE_SEPARATOR.length;
		if (chars > MAX_OUTLINE_CHARS) break;
		kept.push(short);
	}
	if (kept.length === 0) return "";
	const hidden = shown.length - kept.length;
	if (hidden > 0) kept.push(whole ? `… ${hidden} more` : "… more");
	else if (!whole) kept.push("…");
	return kept.join(OUTLINE_SEPARATOR);
}
