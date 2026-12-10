import { Refusal } from "@nightshift/refusal";
import {
	isMarkdown,
	type MarkdownHeading,
	markdownHeadings,
	tableHeadAbove,
} from "../../../contract";
import { type Aged, aged } from "./age";
import {
	type DocumentPage,
	describeFile,
	HEAD_BYTES,
	pagesText,
} from "./describe";

export type TextSpot = { line: number; page: number | null };

export type TextHeading = { text: string; line: number; level: number };

export type KnowledgeText = Aged & {
	path: string;
	title: string;
	text: string;
	size: number;
	truncated: boolean;
	from?: TextSpot;
	next?: TextSpot;
	section?: TextHeading;
	before?: TextHeading[];
	after?: TextHeading[];
	outline?: TextHeading[];
	tableHead?: number;
};

export type ReadFrom = { section?: string; line?: number; page?: number };

const HIT_BYTES = 1500;
const COVER_BYTES = 32 * 1024;
const HEADINGS_AFTER = 3;
const OUTLINE_HEADINGS = 60;
const OUTLINE_MOST = 150;

export function cutText(
	text: string,
	bytes: number,
): { text: string; size: number } {
	const buffer = Buffer.from(text, "utf8");
	if (buffer.length <= bytes) return { text, size: buffer.length };
	const cut = buffer.subarray(0, bytes).toString("utf8").replace(/�$/, "");
	return { text: cut, size: buffer.length };
}

type TextPage = { text: string; page: number | null };

type TextLine = { text: string; line: number; page: number | null };

type SpotText = {
	text: string;
	truncated: boolean;
	from: TextSpot;
	next?: TextSpot;
	section?: TextHeading;
	before?: TextHeading[];
	after?: TextHeading[];
	tableHead?: number;
};

const sameName = (heading: MarkdownHeading, wanted: string) =>
	heading.text.toLowerCase() === wanted;

function linesOf(pages: readonly TextPage[]): TextLine[] {
	return pages.flatMap(({ text, page }) =>
		text.split("\n").map((line, i) => ({ text: line, line: i + 1, page })),
	);
}

function bytesBetween(lines: readonly TextLine[], from: number, to: number) {
	let bytes = 0;
	for (let i = from; i < to; i++) {
		bytes += Buffer.byteLength((lines[i] as TextLine).text) + 1;
	}
	return bytes;
}

function startOf(
	lines: readonly TextLine[],
	headings: readonly MarkdownHeading[],
	from: ReadFrom,
): { start: number; anchor: number } | null {
	const first =
		from.page === undefined
			? 0
			: lines.findIndex((line) => line.page === from.page);
	if (first === -1) return null;
	const wanted = from.section?.trim().toLowerCase();
	if (from.line) {
		const page = (lines[first] as TextLine).page;
		let last = first;
		while (lines[last + 1]?.page === page) last++;
		const anchor = Math.min(first + Math.max(1, from.line) - 1, last);
		if (!wanted) return { start: anchor, anchor };
		const named = headings.filter((heading) => sameName(heading, wanted));
		const above = named.findLast((heading) => heading.line - 1 <= anchor);
		const heading =
			above ??
			named.toSorted(
				(a, b) => Math.abs(a.line - 1 - anchor) - Math.abs(b.line - 1 - anchor),
			)[0];
		if (!heading) return { start: anchor, anchor };
		const start = heading.line - 1;
		return { start, anchor: Math.max(start, anchor) };
	}
	if (wanted) {
		const heading = headings.find(
			(h) => h.line - 1 >= first && sameName(h, wanted),
		);
		if (heading) return { start: heading.line - 1, anchor: heading.line - 1 };
		const found = lines.findIndex(
			(line, i) => i >= first && line.text.toLowerCase().includes(wanted),
		);
		return found === -1 ? null : { start: found, anchor: found };
	}
	return from.page === undefined ? null : { start: first, anchor: first };
}

function coveredTo(lines: readonly TextLine[], anchor: number): number {
	let bytes = 0;
	let covered = anchor;
	while (covered < lines.length && bytes < HIT_BYTES) {
		bytes += Buffer.byteLength((lines[covered] as TextLine).text) + 1;
		covered++;
	}
	return covered;
}

const shown = ({ text, line, level }: MarkdownHeading): TextHeading => ({
	text,
	line,
	level,
});

function joined(lines: readonly TextLine[]): string {
	let text = "";
	for (const [i, line] of lines.entries()) {
		if (i > 0) text += lines[i - 1]?.page === line.page ? "\n" : "\n\n";
		text += line.text;
	}
	return text;
}

function startText(
	pages: readonly TextPage[],
	maxBytes: number,
): { text: string; next?: TextSpot } {
	const lines = linesOf(pages);
	let end = 0;
	let bytes = 0;
	while (end < lines.length) {
		bytes +=
			Buffer.byteLength((lines[end] as TextLine).text) + (end > 0 ? 1 : 0);
		if (bytes > maxBytes) break;
		end++;
	}
	const page = lines[end]?.page;
	const pageStart = lines.findIndex((line) => line.page === page);
	const to = pageStart > 0 ? pageStart : end;
	const next = lines[Math.max(to, 1)];
	return {
		text: cutText(joined(lines.slice(0, Math.max(to, 1))), maxBytes).text,
		...(next ? { next: { line: next.line, page: next.page } } : {}),
	};
}

export function textFrom(
	pages: readonly TextPage[],
	from: ReadFrom | undefined,
	maxBytes: number,
	markdown = false,
): SpotText | null {
	if (!from || (from.section === undefined && !from.line && !from.page)) {
		return null;
	}
	const lines = linesOf(pages);
	const headings =
		markdown && pages.length === 1
			? markdownHeadings((pages[0] as TextPage).text)
			: [];
	const found = startOf(lines, headings, from);
	if (!found) return null;
	const covered = coveredTo(lines, found.anchor);
	const fits = (from: number) => bytesBetween(lines, from, covered) <= maxBytes;
	const small = bytesBetween(lines, 0, lines.length) <= maxBytes;
	const start = small ? 0 : fits(found.start) ? found.start : found.anchor;
	const section = headings.findLast((heading) => heading.line - 1 <= start);
	const ends = headings.find(
		(heading) =>
			heading.line - 1 > start &&
			heading.line - 1 >= covered &&
			(!section || heading.level <= section.level),
	);
	const wholeEnd = ends && !small ? ends.line - 1 : lines.length;
	let end = start;
	let bytes = 0;
	while (end < wholeEnd) {
		bytes += Buffer.byteLength((lines[end] as TextLine).text) + 1;
		if (bytes > maxBytes && end >= covered) break;
		end++;
	}
	const cut = cutText(
		joined(lines.slice(start, end)),
		Math.max(maxBytes, COVER_BYTES),
	);
	const first = lines[start] as TextLine;
	const next = lines[end];
	const top = markdown
		? tableHeadAbove(
				lines.map((line) => line.text),
				start,
			)
		: null;
	const head = top === null ? "" : `${joined(lines.slice(top, top + 2))}\n`;
	const before = headings.findLast((heading) => heading.line - 1 < start);
	const after = headings
		.filter((heading) => heading.line - 1 >= end)
		.slice(0, HEADINGS_AFTER);
	return {
		text: `${head}${cut.text}`,
		truncated: end < wholeEnd || cut.size > Math.max(maxBytes, COVER_BYTES),
		from: { line: first.line, page: first.page },
		...(top === null ? {} : { tableHead: (lines[top] as TextLine).line }),
		...(next ? { next: { line: next.line, page: next.page } } : {}),
		...(section && !small ? { section: shown(section) } : {}),
		...(before && before !== section ? { before: [shown(before)] } : {}),
		...(after.length > 0 ? { after: after.map(shown) } : {}),
	};
}

export function outlineOf(text: string): TextHeading[] {
	const headings = markdownHeadings(text);
	const levels = [...new Set(headings.map((h) => h.level))].sort(
		(a, b) => a - b,
	);
	let picked: MarkdownHeading[] = [];
	for (const level of levels) {
		const upTo = headings.filter((heading) => heading.level <= level);
		if (picked.length > 1 && upTo.length > OUTLINE_HEADINGS) break;
		picked = upTo;
	}
	return picked.slice(0, OUTLINE_MOST).map(shown);
}

function documentPages(docs: readonly DocumentPage[]): TextPage[] {
	return docs.map((doc, i) => ({
		text: doc.pageContent.replace(/\r\n?/g, "\n"),
		page: doc.metadata.loc?.pageNumber ?? (docs.length > 1 ? i + 1 : null),
	}));
}

export function documentResult(
	path: string,
	docs: readonly DocumentPage[] | null,
	maxBytes: number,
	from?: ReadFrom,
	changedAt?: number,
): KnowledgeText {
	if (docs === null) {
		throw new Refusal(
			"invalid",
			`Night Shift cannot read the text of "${path}".`,
		);
	}
	const title = describeFile(path, { docs }).title;
	const pages = documentPages(docs);
	const age = aged(path, "", changedAt);
	const spot = textFrom(pages, from, maxBytes);
	if (spot) {
		return {
			path,
			title,
			...age,
			size: Buffer.byteLength(pages.map((p) => p.text).join("\n\n")),
			...spot,
		};
	}
	const whole = pagesText(docs);
	const size = Buffer.byteLength(whole);
	return {
		path,
		title,
		...age,
		size,
		...(size > maxBytes
			? { ...startText(pages, maxBytes), truncated: true }
			: { text: whole, truncated: false }),
	};
}

export const readsWhole = (
	path: string,
	size: number,
	maxBytes: number,
	from: ReadFrom | undefined,
) => from !== undefined || (size > maxBytes && isMarkdown(path));

export function textResult(
	path: string,
	read: string,
	size: number,
	maxBytes: number,
	from?: ReadFrom,
	changedAt?: number,
): KnowledgeText {
	if (read.includes("\u0000")) {
		throw new Refusal("invalid", `"${path}" is not a text file.`);
	}
	const title = describeFile(path, { text: read }).title;
	const markdown = isMarkdown(path);
	const age = aged(path, read.slice(0, HEAD_BYTES), changedAt);
	const whole = read.replace(/\r\n?/g, "\n");
	const spot = textFrom(
		[{ text: whole, page: null }],
		from,
		maxBytes,
		markdown,
	);
	if (spot) return { path, title, ...age, size, ...spot };
	const truncated = size > maxBytes;
	const outline = markdown && (truncated || from) ? outlineOf(whole) : [];
	return {
		path,
		title,
		...age,
		size,
		truncated,
		...(truncated
			? startText([{ text: whole, page: null }], maxBytes)
			: { text: read }),
		...(outline.length > 1 ? { outline } : {}),
	};
}

export function tooLarge(path: string): Refusal {
	return new Refusal(
		"unavailable",
		`"${path}" is larger than 10 MB. Night Shift does not read its text.`,
	);
}
