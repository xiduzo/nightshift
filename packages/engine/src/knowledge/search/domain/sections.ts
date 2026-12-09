import { createHash } from "node:crypto";
import { type MarkdownHeading, markdownHeadings } from "../../../contract";

export type SectionMetadata = {
	path: string;
	heading: string | null;
	headingPath: string;
	line: number;
	page: number | null;
};

export type SplitSection = { pageContent: string; metadata: SectionMetadata };

export type SectionPage = {
	pageContent: string;
	metadata: { title?: string; loc?: { pageNumber: number } };
};

type IndexedSection = {
	id: string;
	heading: string | null;
	headingPath: string;
	line: number;
	page: number | null;
	text: string;
};

const PATH_SEPARATOR = " › ";

export function embedText(
	title: string,
	headingPath: string,
	text: string,
): string {
	const headings = headingPath === "" ? [] : headingPath.split(PATH_SEPARATOR);
	if (headings.at(-1) === firstLineHeading(text)) headings.pop();
	if (headings[0] === title) headings.shift();
	return `${[title, ...headings].join(PATH_SEPARATOR)}\n\n${text}`;
}

const firstLineHeading = (text: string) =>
	markdownHeadings(text.slice(0, text.indexOf("\n") + 1 || undefined))[0]?.text;

export function sectionId(
	path: string,
	title: string,
	headingPath: string,
	text: string,
): string {
	return createHash("sha256")
		.update(path)
		.update("\0")
		.update(embedText(title, headingPath, text))
		.digest("hex");
}

export function indexedSections(
	path: string,
	title: string,
	sections: readonly SplitSection[],
): IndexedSection[] {
	return sections.map(({ pageContent: text, metadata }) => ({
		id: sectionId(path, title, metadata.headingPath, text),
		heading: metadata.heading,
		headingPath: metadata.headingPath,
		line: metadata.line,
		page: metadata.page,
		text,
	}));
}

export function headingsByLine(text: string): string[][] {
	const at = new Map(markdownHeadings(text).map((h) => [h.line, h]));
	const open: MarkdownHeading[] = [];
	let current: string[] = [];
	return text.split("\n").map((_, i) => {
		const heading = at.get(i + 1);
		if (heading) {
			while ((open.at(-1)?.level ?? 0) >= heading.level) open.pop();
			open.push(heading);
			current = open.map((h) => h.text);
		}
		return current;
	});
}

export function pagesOf(
	content: string | readonly SectionPage[],
): { text: string; page: number | null }[] {
	const pages: readonly SectionPage[] =
		typeof content === "string"
			? [{ pageContent: content, metadata: {} }]
			: content;
	return pages
		.map((doc) => ({
			text: doc.pageContent.replace(/\r\n?/g, "\n"),
			page:
				typeof content === "string"
					? null
					: (doc.metadata.loc?.pageNumber ?? null),
		}))
		.filter((page) => page.text.trim() !== "");
}

export function emptySection(path: string): SplitSection {
	return {
		pageContent: "",
		metadata: { path, heading: null, headingPath: "", line: 1, page: null },
	};
}

export function placedSection(
	path: string,
	text: string,
	at: { line: number; page: number | null },
	headings: readonly string[][],
): SplitSection {
	const open = headings[at.line - 1] ?? [];
	return {
		pageContent: text,
		metadata: {
			path,
			heading: open.at(-1) ?? null,
			headingPath: open.join(PATH_SEPARATOR),
			line: at.line,
			page: at.page,
		},
	};
}
