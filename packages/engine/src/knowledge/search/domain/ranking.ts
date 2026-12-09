type KnowledgeSnippetPart = { text: string; match: boolean };

type KnowledgeFound = "words" | "meaning";

export type KnowledgeSpot = {
	section: string | null;
	line: number;
	page: number | null;
	snippet: KnowledgeSnippetPart[];
	text: string;
};

export type KnowledgeMatch = "all" | "some" | "meaning";

export type KnowledgeHit = KnowledgeSpot & {
	path: string;
	title: string;
	score: number;
	found: KnowledgeFound[];
	match: KnowledgeMatch;
	words: string[];
	also: KnowledgeSpot[];
};

export type KnowledgeSearchMode = "words" | "meaning" | "both";

type SectionPlace = {
	path: string;
	title: string;
	heading: string | null;
	line: number;
	page: number | null;
};

export type WordsRow = SectionPlace & { id: number; fileId: number };

export type WordsHit = WordsRow & {
	words: string[];
	all: boolean;
	share: number;
	strength: number;
};

export type MeaningHit = SectionPlace & { similarity: number; text: string };

export type FusedSpot = { word?: WordsHit; meant?: MeaningHit };

export type FusedFile = {
	path: string;
	title: string;
	score: number;
	found: KnowledgeFound[];
	match: KnowledgeMatch;
	words: string[];
	spots: FusedSpot[];
};

const LIMIT_DEFAULT = 10;
const LIMIT_MAX = 50;
export const SECTION_CANDIDATES = 200;
const RRF_C = 60;
const WORDS_WEIGHT = 2;
const MEANING_CONFIRMS = 5;
const SNIPPET_CHARS = 180;
const PASSAGE_CHARS = 1600;
const ALSO_SECTIONS = 1;
const ALSO_WITHIN = 5;

const MATCH_OPEN = "\u0002";
const MATCH_CLOSE = "\u0003";

export function hitLimit(limit: number | undefined): number {
	return Math.min(Math.max(1, Math.floor(limit ?? LIMIT_DEFAULT)), LIMIT_MAX);
}

export function fuseRanks(
	lists: readonly { keys: readonly string[]; weight: number }[],
	c = RRF_C,
): { key: string; score: number }[] {
	const scores = new Map<string, number>();
	for (const { keys, weight } of lists) {
		for (const [i, key] of keys.entries()) {
			scores.set(key, (scores.get(key) ?? 0) + weight / (c + i + 1));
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

const COMMON_SHARE = 0.5;
const ABSENT_SHARE = 0.0001;
const STRONG_SHARE = 0.5;
const WEAK_PLACES = 3;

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

const STOP_WORDS = new Set(
	"a an and are as at be but by can did do does for from get gets has have how i if in into is it its me my no not of on or our should so than that the their then there this to was we what when where which who why will with would you your aan als bij dan dat de die door een en er het hoe hoeveel maar met naar niet om ook op te van voor waar waarom wat welke wie wordt zijn".split(
		" ",
	),
);

export type ContentTerm = QueryTerm & { weight: number };

export function contentTerms(
	terms: readonly QueryTerm[],
	shares: readonly number[],
): ContentTerm[] {
	const shared = terms.map((term, at) => ({ term, share: shares[at] ?? 0 }));
	const carries = shared.filter(
		({ term, share }) =>
			term.phrase ||
			(share <= COMMON_SHARE &&
				!STOP_WORDS.has(
					term.text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""),
				)),
	);
	return (carries.length > 0 ? carries : shared).map(({ term, share }) => ({
		...term,
		weight: Math.log(1 + 1 / Math.max(share, ABSENT_SHARE)),
	}));
}

export function gradeWords(
	rows: readonly (WordsRow & { score: number })[],
	terms: readonly ContentTerm[],
	holders: readonly ReadonlySet<number>[],
): WordsHit[] {
	const total = terms.reduce((sum, term) => sum + term.weight, 0);
	return rows
		.map(({ score, ...place }) => {
			const held = terms.filter(
				(_, at) => holders.length === 0 || holders[at]?.has(place.id),
			);
			const coverage = terms.length > 0 ? held.length / terms.length : 1;
			return {
				...place,
				words: held.map((term) => term.text),
				all: held.length === terms.length,
				share:
					total > 0
						? held.reduce((sum, term) => sum + term.weight, 0) / total
						: 1,
				strength: score * coverage,
			};
		})
		.sort((a, b) => b.strength - a.strength);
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

export function passage(
	text: string,
	snippet: readonly KnowledgeSnippetPart[],
): string {
	const whole = text.trim();
	if (whole.length <= PASSAGE_CHARS) return whole;
	const found = snippet.find((part) => part.match)?.text ?? "";
	const at = found === "" ? 0 : Math.max(0, whole.indexOf(found));
	const from = Math.max(
		0,
		Math.min(at - Math.floor(PASSAGE_CHARS / 3), whole.length - PASSAGE_CHARS),
	);
	const lineStart = from === 0 ? 0 : whole.indexOf("\n", from) + 1;
	const start =
		lineStart > 0 && lineStart <= at && lineStart - from < PASSAGE_CHARS / 3
			? lineStart
			: from;
	const cut = whole.slice(start, start + PASSAGE_CHARS);
	const lineEnd = cut.lastIndexOf("\n");
	const body =
		start + PASSAGE_CHARS < whole.length && lineEnd > PASSAGE_CHARS / 2
			? cut.slice(0, lineEnd)
			: cut;
	return `${start > 0 ? "…" : ""}${body.trim()}${start + body.length < whole.length ? "…" : ""}`;
}

const spotKey = (hit: SectionPlace) =>
	`${hit.path}\n${hit.page ?? ""}\n${hit.line}`;

function firstOfEach<T extends SectionPlace>(
	hits: readonly T[],
): Map<string, T> {
	const out = new Map<string, T>();
	for (const hit of hits) {
		const key = spotKey(hit);
		if (!out.has(key)) out.set(key, hit);
	}
	return out;
}

export function fuseHits(options: {
	words: readonly WordsHit[];
	meant: readonly MeaningHit[];
	floor: number;
	limit: number;
	keep: (path: string) => boolean;
}): FusedFile[] {
	const { floor, limit, keep } = options;
	const words = firstOfEach(options.words);
	const meant = firstOfEach(options.meant);
	const paths = {
		words: new Set(options.words.map((hit) => hit.path)),
		meaning: new Set(options.meant.map((hit) => hit.path)),
	};
	const files = new Map<string, FusedFile>();
	const within = Math.min(ALSO_WITHIN, limit);
	let seen = 0;
	const meantKeys = [...meant.keys()];
	const wordKeys = [...words.keys()];
	const confirms = new Set(
		wordKeys.length > 0 ? meantKeys.slice(0, MEANING_CONFIRMS) : meantKeys,
	);
	for (const { key, score } of fuseRanks([
		{ keys: wordKeys, weight: WORDS_WEIGHT },
		{ keys: meantKeys, weight: 1 },
	])) {
		const word = words.get(key);
		const meanHit = meant.get(key);
		const best = word ?? meanHit;
		if (!best || !keep(best.path)) continue;
		if (!word && (meanHit?.similarity ?? 0) < floor) continue;
		seen += 1;
		const sure =
			(word !== undefined && word.share >= STRONG_SHARE) ||
			(meanHit !== undefined &&
				meanHit.similarity >= floor &&
				confirms.has(key));
		const spot: FusedSpot = {
			...(word ? { word } : {}),
			...(meanHit ? { meant: meanHit } : {}),
		};
		const file = files.get(best.path);
		if (file) {
			if (file.spots.length <= ALSO_SECTIONS && seen <= within) {
				file.spots.push(spot);
			}
			continue;
		}
		if (files.size >= limit) continue;
		if (!sure && files.size >= WEAK_PLACES) continue;
		const found: KnowledgeFound[] = [];
		if (paths.words.has(best.path)) found.push("words");
		if (paths.meaning.has(best.path)) found.push("meaning");
		files.set(best.path, {
			path: best.path,
			title: best.title,
			score,
			found,
			match: !word ? "meaning" : word.all ? "all" : "some",
			words: word?.words ?? [],
			spots: [spot],
		});
	}
	return [...files.values()];
}

export function hitOf(
	file: FusedFile,
	shown: readonly KnowledgeSpot[],
): KnowledgeHit | null {
	const [first, ...also] = shown.filter(
		(spot, at) =>
			shown.findIndex((s) => s.page === spot.page && s.line === spot.line) ===
			at,
	);
	if (!first) return null;
	return {
		path: file.path,
		title: file.title,
		...first,
		score: file.score,
		found: file.found,
		match: file.match,
		words: file.words,
		also,
	};
}
