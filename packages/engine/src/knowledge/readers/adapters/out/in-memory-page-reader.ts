import type { PageReader } from "../../application/ports";
import {
	fingerprintOf,
	type NotRead,
	type PageRead,
	type ReadMark,
} from "../../domain/page-read";

export type TwinPage = {
	title: string;
	markdown: string;
	links?: string[];
	contentType?: string;
};

export function inMemoryPageReader(kind: PageReader["kind"] = "nightshift") {
	const pages = new Map<string, TwinPage>();
	const refused = new Map<string, NotRead>();
	let site: string[] | null = null;
	const twin = {
		kind,
		asked: [] as { url: string; before?: ReadMark }[],
		maps: [] as { start: string; limit: number }[],
		put(url: string, page: TwinPage) {
			refused.delete(url);
			pages.set(url, page);
		},
		refuse(url: string, notRead: NotRead) {
			refused.set(url, notRead);
		},
		mapTo(urls: string[]) {
			site = urls;
		},
		async read(
			url: string,
			options: { before?: ReadMark; signal?: AbortSignal },
		): Promise<PageRead> {
			twin.asked.push({
				url,
				...(options.before ? { before: options.before } : {}),
			});
			const no = refused.get(url);
			if (no) return no;
			const page = pages.get(url);
			if (!page) {
				return { status: "gone", reason: "The page is not there any more." };
			}
			const mark = { fingerprint: fingerprintOf(page.title, page.markdown) };
			if (options.before?.fingerprint === mark.fingerprint) {
				return { status: "unchanged", mark };
			}
			return {
				status: "read",
				title: page.title,
				markdown: page.markdown,
				links: page.links ?? [],
				mark,
				contentType: page.contentType ?? "text/html",
			};
		},
	};
	const map: PageReader["map"] = async (start, { limit }) => {
		twin.maps.push({ start, limit });
		return (site ?? []).slice(0, limit);
	};
	return {
		...twin,
		get map() {
			return site === null ? undefined : map;
		},
	} satisfies PageReader & typeof twin;
}

export type InMemoryPageReader = ReturnType<typeof inMemoryPageReader>;
