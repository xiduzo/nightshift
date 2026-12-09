import { parseHTML } from "linkedom";
import {
	absoluteLink,
	nameOfAddress,
	pageDays,
	type Seen,
} from "../../domain/page-read";

const FEW_WORDS = 30;

const SIGNIN_WORDS = 150;

const SHOWN_AT_A_WIDTH =
	/^(?:min|max)-\[[^\]]+\]:(?:block|flex|grid|inline|table|contents)/;

const LABEL_WORD = /^(?:share|follow|authors?)$/i;

const MAX_SPAN = 50;

type Page = ReturnType<typeof parseHTML>["document"];
type PageElement = NonNullable<ReturnType<Page["querySelector"]>>;

export const countWords = (text: string) =>
	text.split(/\s+/).filter((word) => /\w/.test(word)).length;

const spanOf = (cell: PageElement, name: "colspan" | "rowspan") => {
	const written = cell
		.getAttributeNames()
		.find((attribute: string) => attribute.toLowerCase() === name);
	if (written === undefined) return 1;
	const span = Math.floor(Number(cell.getAttribute(written)));
	cell.removeAttribute(written);
	return span > 1 ? Math.min(span, MAX_SPAN) : 1;
};

function spreadSpans(table: PageElement): void {
	const carried = new Map<number, { cell: PageElement; rows: number }>();
	for (const row of table.querySelectorAll("tr")) {
		const cells = [...row.children].filter(
			(cell) => cell.tagName === "TD" || cell.tagName === "TH",
		);
		let column = 0;
		const carry = (before: PageElement | null) => {
			for (let from = carried.get(column); from; from = carried.get(column)) {
				row.insertBefore(from.cell.cloneNode(true), before);
				if (--from.rows === 0) carried.delete(column);
				column++;
			}
		};
		for (const cell of cells) {
			carry(cell);
			const columns = spanOf(cell, "colspan");
			const rows = spanOf(cell, "rowspan");
			const wide = cells.length === 1 && carried.size === 0 ? 1 : columns;
			for (let i = 0; i < wide; i++) {
				if (rows > 1) carried.set(column, { cell, rows: rows - 1 });
				if (i > 0) row.insertBefore(cell.cloneNode(true), cell.nextSibling);
				column++;
			}
		}
		carry(null);
	}
}

function keepTablesAndCode(document: Page): void {
	for (const element of document.querySelectorAll('[class~="hidden"]')) {
		const tokens = (element.getAttribute("class") ?? "").split(/\s+/);
		if (tokens.some((token: string) => SHOWN_AT_A_WIDTH.test(token))) {
			element.classList.remove("hidden");
		}
	}
	for (const table of document.querySelectorAll("table.infobox")) {
		table.classList.remove("infobox");
	}
	for (const table of document.querySelectorAll("table")) {
		if (table.querySelector("table") === null) spreadSpans(table);
	}
	for (const token of document.querySelectorAll("pre span")) {
		const text = token.textContent ?? "";
		if (token.children.length === 0 && LABEL_WORD.test(text.trim())) {
			token.replaceWith(document.createTextNode(text));
		}
	}
}

export async function htmlPage(html: string, url: string): Promise<Seen> {
	const { document } = parseHTML(html);
	const meta = (name: string) =>
		document
			.querySelector(`meta[property="${name}"], meta[name="${name}"]`)
			?.getAttribute("content") ?? "";
	const base = absoluteLink(
		document.querySelector("base[href]")?.getAttribute("href") ?? url,
		url,
	);
	const links = new Set<string>();
	for (const anchor of document.querySelectorAll("a[href]")) {
		const link = absoluteLink(anchor.getAttribute("href") ?? "", base ?? url);
		if (link !== null) links.add(link);
	}
	const feeds = [
		...document.querySelectorAll('link[rel~="alternate"][href]'),
	].flatMap((link) => {
		const type = (link.getAttribute("type") ?? "").toLowerCase();
		if (!/rss|atom|feed\+json/.test(type)) return [];
		const href = absoluteLink(link.getAttribute("href") ?? "", base ?? url);
		return href === null ? [] : [href];
	});
	const ogType = meta("og:type").toLowerCase();
	const media =
		meta("og:video") !== "" ||
		meta("og:video:url") !== "" ||
		meta("og:audio") !== "" ||
		ogType.startsWith("video") ||
		ogType.startsWith("music");
	const scripted =
		document.querySelectorAll("script[src]").length > 0 ||
		document.querySelector("noscript") !== null;
	const password = document.querySelector('input[type="password"]') !== null;
	const bodyWords = countWords(document.body?.textContent ?? "");
	const ownTitle = (document.querySelector("title")?.textContent ?? "").trim();
	if (password && bodyWords < SIGNIN_WORDS) {
		return { status: "signin", reason: "The page asks you to sign in first." };
	}
	keepTablesAndCode(document);
	const { Defuddle } = await import("defuddle/node");
	const result = await Defuddle(
		document as unknown as Parameters<typeof Defuddle>[0],
		url,
		{
			markdown: true,
			useAsync: false,
		},
	);
	const markdown = result.content.trim();
	const words = countWords(markdown);
	if (words < FEW_WORDS && scripted && !media) {
		return {
			status: "needs-browser",
			reason: "The page shows its text only in a browser.",
		};
	}
	return {
		kind: "html",
		title: (result.title || ownTitle || nameOfAddress(url)).trim(),
		markdown,
		links: [...links],
		feeds,
		media,
		words,
		...pageDays({
			published: result.published,
			updated: meta("article:modified_time") || meta("og:updated_time"),
		}),
	};
}
