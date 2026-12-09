import { createHash } from "node:crypto";
import { parseInstant } from "@nightshift/time";

export type ReadMark = {
	etag?: string;
	lastModified?: string;
	fingerprint: string;
};

export type KeptRead = { mark: ReadMark; links: string[] };

export type NotRead = {
	status: "signin" | "gone" | "blocked" | "needs-browser" | "failed";
	reason: string;
};

export type PageDays = { published?: number; updated?: number };

export type PageRead =
	| ({
			status: "read";
			title: string;
			markdown: string;
			links: string[];
			mark: ReadMark;
			contentType: string;
	  } & PageDays)
	| { status: "unchanged"; mark: ReadMark }
	| NotRead;

export type Seen =
	| ({
			kind: "html";
			title: string;
			markdown: string;
			links: string[];
			feeds: string[];
			media: boolean;
			words: number;
	  } & PageDays)
	| {
			kind: "feed";
			title: string;
			markdown: string;
			links: string[];
			dates: number[];
			items: number;
	  }
	| {
			kind: "file";
			type: "pdf" | "word" | "text";
			title: string;
			markdown: string;
	  }
	| NotRead;

export type Looked = {
	seen: Seen | null;
	contentType: string;
	url: string;
	etag?: string;
	lastModified?: string;
};

export const READER_USER_AGENT =
	"NightShift-knowledge/1 (+https://github.com/xiduzo/nightshift)";

export function fingerprintOf(title: string, markdown: string): string {
	return createHash("sha256")
		.update(title)
		.update("\n")
		.update(markdown)
		.digest("hex");
}

export function pageDays(said: {
	published?: string | undefined;
	updated?: string | undefined;
}): PageDays {
	const at = (text: string | undefined) => {
		const instant = text?.trim() ? parseInstant(text) : Number.NaN;
		return Number.isNaN(instant) ? undefined : instant;
	};
	const published = at(said.published);
	const updated = at(said.updated);
	return {
		...(published === undefined ? {} : { published }),
		...(updated === undefined ? {} : { updated }),
	};
}

export function readOrUnchanged(
	read: Omit<Extract<PageRead, { status: "read" }>, "mark" | "status">,
	before: ReadMark | undefined,
): PageRead {
	const mark = { fingerprint: fingerprintOf(read.title, read.markdown) };
	if (before?.fingerprint === mark.fingerprint) {
		return { status: "unchanged", mark };
	}
	return { status: "read", ...read, mark };
}

export function linksOfMarkdown(markdown: string, base?: string): string[] {
	const found = new Set<string>();
	for (const match of markdown.matchAll(/\]\(\s*<?([^)\s>]+)>?/g)) {
		const link = absoluteLink(match[1] ?? "", base);
		if (link !== null) found.add(link);
	}
	return [...found];
}

export function absoluteLink(href: string, base?: string): string | null {
	try {
		const url = base === undefined ? new URL(href) : new URL(href, base);
		if (url.protocol !== "http:" && url.protocol !== "https:") return null;
		url.hash = "";
		return url.href;
	} catch {
		return null;
	}
}

export function nameOfAddress(address: string): string {
	try {
		const url = new URL(address);
		const last = url.pathname.split("/").filter(Boolean).at(-1);
		return last ? decodeURIComponent(last) : url.hostname;
	} catch {
		return address;
	}
}
