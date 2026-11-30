import type { Seen } from "./page-read";
import { cleanAddress } from "./site";

export const LOOK_MS = 8_000;

const KEEP_MS = 5 * 60_000;

const MAX_KEPT = 200;

export const MAP_LIMIT = 500;

export const LOOKS_AT_ONCE = 4;

const STARTS =
	/^(index|overview|introduction|intro|getting-started|start|home|readme|contents|toc)(\.html?)?$/i;

export const LOOK_WORDS = {
	notAnAddress: "This is not a web address.",
	notWeb: "The address must start with http:// or https://.",
	robots: "The site asks readers to stay away from this page.",
	noAnswer: "The page did not answer.",
	late: "The page did not answer in time.",
	media: "This is video or audio. An agent can get its transcript.",
} as const;

export type LinkLook = {
	url: string;
	kind:
		| "page"
		| "section"
		| "feed"
		| "file"
		| "signin"
		| "media"
		| "gone"
		| "needs-browser"
		| "blocked"
		| "failed";
	title: string | null;
	section: {
		folder: string;
		pages: number;
		from: "sitemap" | "map" | "links";
		starts: boolean;
	} | null;
	feed: string | null;
	items: { count: number; perWeek: number | null } | null;
	fileType: "pdf" | "word" | "text" | null;
	reason: string | null;
};

export const emptyLook = (url: string): Omit<LinkLook, "kind"> => ({
	url,
	title: null,
	section: null,
	feed: null,
	items: null,
	fileType: null,
	reason: null,
});

export function perWeek(dates: readonly number[], at: number): number | null {
	if (dates.length === 0) return null;
	const weeks = 4;
	const since = at - weeks * 7 * 24 * 60 * 60_000;
	const recent = dates.filter((date) => date >= since && date <= at).length;
	return Math.round((recent / weeks) * 10) / 10;
}

export function startsFolder(url: string): boolean {
	const path = new URL(cleanAddress(url)).pathname;
	if (path === "" || path.endsWith("/")) return true;
	return STARTS.test(path.split("/").at(-1) ?? "");
}

export const pagesUnder = (folder: string, pages: readonly string[]) =>
	new Set(pages.map(cleanAddress).filter((page) => page.startsWith(folder)))
		.size;

export function notReadLook(
	url: string,
	seen: Extract<Seen, { status: string }>,
): LinkLook {
	const kind = seen.status === "failed" ? "failed" : seen.status;
	return { ...emptyLook(url), kind, reason: seen.reason };
}

export type LookMemo = {
	get(key: string, at: number): LinkLook | null;
	keep(key: string, at: number, look: LinkLook): void;
};

export const lookKey = (projectId: string, reader: string, url: string) =>
	`${projectId} ${reader} ${url}`;

export function createLookMemo(): LookMemo {
	const kept = new Map<string, { at: number; look: LinkLook }>();
	return {
		get(key, at) {
			const known = kept.get(key);
			return known && at - known.at < KEEP_MS ? known.look : null;
		},
		keep(key, at, look) {
			kept.delete(key);
			kept.set(key, { at, look });
			for (const old of kept.keys()) {
				if (kept.size <= MAX_KEPT) break;
				kept.delete(old);
			}
		},
	};
}
