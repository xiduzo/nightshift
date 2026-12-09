type KnowledgeSnippetPart = { text: string; match: boolean };

type KnowledgeFound = "words" | "meaning";

export type KnowledgeHit = {
	path: string;
	title: string;
	section: string | null;
	line: number;
	page: number | null;
	snippet: KnowledgeSnippetPart[];
	score: number;
	found: KnowledgeFound[];
};

export type KnowledgeSearchMode = "words" | "meaning" | "both";

export type WordsHit = {
	path: string;
	title: string;
	heading: string | null;
	line: number;
	page: number | null;
	snippet: KnowledgeSnippetPart[];
};

export type MeaningHit = WordsHit & {
	similarity: number;
};

const LIMIT_DEFAULT = 10;
const LIMIT_MAX = 50;
const FUSE_DEPTH = 20;
export const SECTION_CANDIDATES = 200;
const RRF_C = 60;
const SNIPPET_CHARS = 180;

const MATCH_OPEN = "\u0002";
const MATCH_CLOSE = "\u0003";

export function hitLimit(limit: number | undefined): number {
	return Math.min(Math.max(1, Math.floor(limit ?? LIMIT_DEFAULT)), LIMIT_MAX);
}

export const fuseDepth = (limit: number) => Math.max(limit, FUSE_DEPTH);

export function fuseRanks(
	lists: readonly (readonly string[])[],
	c = RRF_C,
): { key: string; score: number }[] {
	const scores = new Map<string, number>();
	for (const list of lists) {
		for (const [i, key] of list.entries()) {
			scores.set(key, (scores.get(key) ?? 0) + 1 / (c + i + 1));
		}
	}
	return [...scores]
		.map(([key, score]) => ({ key, score }))
		.sort((a, b) => b.score - a.score);
}

export function sectionStart(text: string): KnowledgeSnippetPart[] {
	const flat = (lines: string[]) => lines.join(" ").replace(/\s+/g, " ").trim();
	const lines = text.split("\n");
	const body =
		flat(lines.filter((line) => !/^\s{0,3}#{1,6}\s/.test(line))) ||
		flat(lines.map((line) => line.replace(/^\s{0,3}#{1,6}\s+/, "")));
	if (body === "") return [];
	if (body.length <= SNIPPET_CHARS) return [{ text: body, match: false }];
	const cut = body.slice(0, SNIPPET_CHARS);
	const space = cut.lastIndexOf(" ");
	return [
		{
			text: `${(space > SNIPPET_CHARS / 2 ? cut.slice(0, space) : cut).trimEnd()}…`,
			match: false,
		},
	];
}

export type QueryTerm = { text: string; phrase: boolean; prefix: boolean };

const COMMON_SHARE = 0.2;

export function queryTerms(input: string): QueryTerm[] {
	const terms: QueryTerm[] = [];
	for (const found of input.matchAll(/"([^"]*)"|(\S+)/g)) {
		const phrase = found[1] !== undefined;
		const raw = (found[1] ?? found[2] ?? "").replace(/"/g, " ").trim();
		const prefix = !phrase && raw.endsWith("*");
		const text = raw.replace(/\*+$/, "").trim();
		if (!/[\p{L}\p{N}]/u.test(text)) continue;
		terms.push({ text, phrase, prefix });
	}
	const last = terms.at(-1);
	if (last && !last.phrase) last.prefix = true;
	return terms;
}

export function matchQuery(
	terms: readonly QueryTerm[],
	mode: "all" | "any",
): string {
	return terms
		.map((term) => `"${term.text}"${term.prefix ? "*" : ""}`)
		.join(mode === "all" ? " " : " OR ");
}

export function rareTerms(
	terms: readonly QueryTerm[],
	shares: readonly number[],
): readonly QueryTerm[] {
	const rare = terms.filter((_, at) => {
		const share = shares[at] ?? 0;
		return share > 0 && share <= COMMON_SHARE;
	});
	return rare.length > 0 ? rare : terms;
}

export function snippetParts(raw: string): KnowledgeSnippetPart[] {
	const parts: KnowledgeSnippetPart[] = [];
	const push = (text: string, match: boolean) => {
		const flat = text.replace(/\s+/g, " ");
		if (flat === "") return;
		const prev = parts.at(-1);
		if (prev && prev.match === match) prev.text += flat;
		else parts.push({ text: flat, match });
	};
	let rest = raw;
	while (rest !== "") {
		const start = rest.indexOf(MATCH_OPEN);
		if (start < 0) {
			push(rest, false);
			break;
		}
		push(rest.slice(0, start), false);
		const end = rest.indexOf(MATCH_CLOSE, start);
		const stop = end < 0 ? rest.length : end;
		push(rest.slice(start + 1, stop), true);
		rest = end < 0 ? "" : rest.slice(end + 1);
	}
	const first = parts[0];
	if (first && !first.match) first.text = first.text.trimStart();
	const final = parts.at(-1);
	if (final && !final.match) final.text = final.text.trimEnd();
	return parts.filter((part) => part.text !== "");
}

export function fuseHits(options: {
	words: readonly WordsHit[];
	meant: readonly MeaningHit[];
	floor: number;
	limit: number;
	keep: (path: string) => boolean;
}): KnowledgeHit[] {
	const { words, meant, floor, limit, keep } = options;
	const byPath = {
		words: new Map(words.map((hit) => [hit.path, hit])),
		meaning: new Map(meant.map((hit) => [hit.path, hit])),
	};
	const close = (path: string) =>
		byPath.words.has(path) ||
		(byPath.meaning.get(path)?.similarity ?? 0) >= floor;
	return fuseRanks([words.map((hit) => hit.path), meant.map((hit) => hit.path)])
		.filter(({ key }) => close(key))
		.filter(({ key }) => keep(key))
		.slice(0, limit)
		.flatMap(({ key, score }) => {
			const word = byPath.words.get(key);
			const meanHit = byPath.meaning.get(key);
			const best = word ?? meanHit;
			if (!best) return [];
			const found: KnowledgeFound[] = [];
			if (word) found.push("words");
			if (meanHit) found.push("meaning");
			return [
				{
					path: best.path,
					title: best.title,
					section: best.heading,
					line: best.line,
					page: best.page,
					snippet: best.snippet,
					score,
					found,
				},
			];
		});
}
