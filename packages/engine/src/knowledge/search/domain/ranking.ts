import { DAY_MS } from "@nightshift/time";
import { tableHeadAbove } from "../../../contract";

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

export type HitAge = {
	age?: {
		day: string;
		of: "updated" | "published" | "named" | "read" | "changed";
	};
	source?: string;
};

export type KnowledgeCopy = {
	path: string;
	why: "older" | "shorter" | "same";
};

export type CopyLead = { first: string; why: "newer" | "longer" };

export type KnowledgeAlso = KnowledgeSpot & { copy?: KnowledgeCopy };

export type KnowledgeHit = KnowledgeSpot &
	HitAge & {
		path: string;
		title: string;
		score: number;
		found: KnowledgeFound[];
		match: KnowledgeMatch;
		words: string[];
		also: KnowledgeAlso[];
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

export type FusedCopy = KnowledgeCopy & { spot: FusedSpot };

export type CopyFold = {
	same(a: FusedSpot, b: FusedSpot): boolean;
	lead(a: string, b: string): CopyLead | null;
	versions(a: string, b: string): boolean;
	holds(path: string, spot: FusedSpot): boolean;
};

export type FusedFile = {
	path: string;
	title: string;
	score: number;
	found: KnowledgeFound[];
	match: KnowledgeMatch;
	words: string[];
	spots: FusedSpot[];
	copies: FusedCopy[];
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
const FOLD_WITHIN = 60;
const FOLD_SPOTS = 4;
const COPIES_NAMED = 3;
const LOST_GAP = 0.2;
const MEANT_GAP = 0.03;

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
	const lead = start > 0 ? tableLead(whole, start) : "";
	const room = PASSAGE_CHARS - lead.length;
	const cut = whole.slice(start, start + room);
	const lineEnd = cut.lastIndexOf("\n");
	const body =
		start + room < whole.length && lineEnd > room / 2
			? cut.slice(0, lineEnd)
			: cut;
	return `${start > 0 ? `${lead}…` : ""}${body.trim()}${start + body.length < whole.length ? "…" : ""}`;
}

function tableLead(whole: string, start: number): string {
	const lines = whole.split("\n");
	const at = whole.slice(0, start).split("\n").length - 1;
	const top = tableHeadAbove(lines, at);
	return top === null ? "" : `${lines[top]}\n${lines[top + 1]}\n`;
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
	fold?: CopyFold;
}): FusedFile[] {
	const { floor, limit, keep, fold } = options;
	const words = firstOfEach(options.words);
	const meant = firstOfEach(options.meant);
	const paths = {
		words: new Set(options.words.map((hit) => hit.path)),
		meaning: new Set(options.meant.map((hit) => hit.path)),
	};
	const files: FusedFile[] = [];
	const byPath = new Map<string, FusedFile>();
	const known = new Map<FusedFile, FusedSpot[]>();
	const folded = new Set<string>();
	const hidden = new Map<string, FusedFile>();
	const reach = new Map<string, number>();
	for (const hit of options.words) {
		reach.set(hit.path, Math.max(reach.get(hit.path) ?? 0, hit.share));
	}
	const nearness = new Map<string, number>();
	for (const hit of options.meant) {
		nearness.set(
			hit.path,
			Math.max(nearness.get(hit.path) ?? 0, hit.similarity),
		);
	}
	const within = Math.min(ALSO_WITHIN, limit);
	let seen = 0;
	let compared = 0;
	const meantKeys = [...meant.keys()];
	const wordKeys = [...words.keys()];
	const confirms = new Set(
		wordKeys.length > 0 ? meantKeys.slice(0, MEANING_CONFIRMS) : meantKeys,
	);
	const remember = (file: FusedFile, spot: FusedSpot) => {
		const spots = known.get(file) ?? [];
		if (spots.length < FOLD_SPOTS) known.set(file, [...spots, spot]);
	};
	const twinOf = (spot: FusedSpot) => {
		if (!fold || files.length >= limit || compared >= FOLD_WITHIN) return;
		compared += 1;
		return files.find((file) =>
			(known.get(file) ?? []).some((other) => fold.same(other, spot)),
		);
	};
	const sureOf = ({ word, meant: meanHit }: FusedSpot) =>
		(word !== undefined && word.share >= STRONG_SHARE) ||
		(meanHit !== undefined &&
			meanHit.similarity >= floor &&
			confirms.has(spotKey(meanHit)));
	const lost = (spot: FusedSpot, under: string) => {
		if (!fold || !sureOf(spot) || fold.holds(under, spot)) return false;
		return spot.word
			? (reach.get(under) ?? 0) + LOST_GAP <= spot.word.share
			: (nearness.get(under) ?? 0) + MEANT_GAP <= (spot.meant?.similarity ?? 0);
	};
	const versionOf = (path: string) =>
		fold && seen <= FOLD_WITHIN
			? files.find((file) => fold.versions(path, file.path))
			: undefined;
	const lead = (
		path: string,
		title: string,
		spot: FusedSpot,
	): Omit<FusedFile, "score" | "copies"> => ({
		path,
		title,
		found: (["words", "meaning"] as const).filter((by) => paths[by].has(path)),
		match: !spot.word ? "meaning" : spot.word.all ? "all" : "some",
		words: spot.word?.words ?? [],
		spots: [spot],
	});
	for (const { key, score } of fuseRanks([
		{ keys: wordKeys, weight: WORDS_WEIGHT },
		{ keys: meantKeys, weight: 1 },
	])) {
		const word = words.get(key);
		const meanHit = meant.get(key);
		const best = word ?? meanHit;
		if (!best || !keep(best.path)) continue;
		if (!word && (meanHit?.similarity ?? 0) < floor) continue;
		const spot: FusedSpot = {
			...(word ? { word } : {}),
			...(meanHit ? { meant: meanHit } : {}),
		};
		const file = byPath.get(best.path);
		const over = hidden.get(best.path);
		seen += 1;
		if (over) {
			if (!lost(spot, over.path)) continue;
			hidden.delete(best.path);
			over.copies = over.copies.filter((copy) => copy.path !== best.path);
		}
		const twin = file || over ? undefined : twinOf(spot);
		const kin =
			file || over
				? undefined
				: twin && fold?.versions(best.path, twin.path)
					? twin
					: versionOf(best.path);
		const whyOf = (order: CopyLead | null) =>
			!order ? "same" : order.why === "newer" ? "older" : "shorter";
		if (fold && kin) {
			const order = fold.lead(best.path, kin.path);
			if (order?.first !== best.path) {
				if (!lost(spot, kin.path)) {
					if (!folded.has(best.path)) {
						kin.copies.push({ path: best.path, why: whyOf(order), spot });
					}
					folded.add(best.path);
					hidden.set(best.path, kin);
					continue;
				}
			} else if (!kin.spots.some((old) => lost(old, best.path))) {
				const [old] = kin.spots as [FusedSpot, ...FusedSpot[]];
				byPath.delete(kin.path);
				folded.add(kin.path);
				hidden.set(kin.path, kin);
				kin.copies.unshift({ path: kin.path, why: whyOf(order), spot: old });
				Object.assign(kin, lead(best.path, best.title, spot));
				byPath.set(best.path, kin);
				known.set(kin, [spot]);
				continue;
			}
		} else if (fold && twin) {
			if (folded.has(best.path)) continue;
			folded.add(best.path);
			const order = fold.lead(best.path, twin.path);
			const why = whyOf(order);
			if (order?.first !== best.path) {
				twin.copies.push({ path: best.path, why, spot });
				continue;
			}
			const [old, ...rest] = twin.spots as [FusedSpot, ...FusedSpot[]];
			const before = { path: twin.path, title: twin.title, score: twin.score };
			byPath.delete(before.path);
			folded.add(before.path);
			twin.copies.unshift({ path: before.path, why, spot: old });
			Object.assign(twin, lead(best.path, best.title, spot));
			byPath.set(best.path, twin);
			known.set(twin, [spot, old]);
			const [next] = rest;
			if (next) {
				const own = {
					...lead(before.path, before.title, next),
					score: before.score,
					copies: [],
				};
				files.splice(files.indexOf(twin) + 1, 0, own);
				byPath.set(before.path, own);
				known.set(own, [next]);
			}
			continue;
		}
		const sure = sureOf(spot);
		if (file) {
			if (file.spots.length <= ALSO_SECTIONS && seen <= within) {
				file.spots.push(spot);
			}
			remember(file, spot);
			continue;
		}
		if (files.length >= limit) continue;
		if (!sure && files.length >= WEAK_PLACES) continue;
		const made = { ...lead(best.path, best.title, spot), score, copies: [] };
		files.push(made);
		byPath.set(best.path, made);
		remember(made, spot);
	}
	return files.map((file) => ({
		...file,
		copies: file.copies.slice(0, COPIES_NAMED),
	}));
}

export function hitOf(
	file: FusedFile,
	shown: readonly KnowledgeSpot[],
	copies: readonly KnowledgeAlso[] = [],
	age: HitAge = {},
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
		...age,
		...first,
		score: file.score,
		found: file.found,
		match: file.match,
		words: file.words,
		also: [...also, ...copies],
	};
}

const SHINGLE_WORDS = 5;
const SHINGLES_LEAST = 8;
const COPY_SHARE = 0.6;
const LONGER = 1.25;

export function shingles(text: string): Set<string> {
	const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
	const out = new Set<string>();
	for (let at = 0; at + SHINGLE_WORDS <= words.length; at++) {
		out.add(words.slice(at, at + SHINGLE_WORDS).join(" "));
	}
	return out;
}

export function nearCopy(
	a: ReadonlySet<string>,
	b: ReadonlySet<string>,
	share = COPY_SHARE,
): boolean {
	const [small, large] = a.size <= b.size ? [a, b] : [b, a];
	if (small.size < SHINGLES_LEAST) return false;
	const needed = Math.ceil(small.size * share);
	let both = 0;
	let left = small.size;
	for (const shingle of small) {
		if (large.has(shingle)) both += 1;
		left -= 1;
		if (both >= needed) return true;
		if (both + left < needed) return false;
	}
	return false;
}

export type CopyFacts = {
	path: string;
	day: string | null;
	size: number;
	changedAt: number;
};

const numbersOf = (path: string) => (path.match(/\d+/g) ?? []).map(Number);

function laterName(a: string, b: string): string | null {
	if (a.replace(/\d+/g, "#") !== b.replace(/\d+/g, "#")) return null;
	const [one, other] = [numbersOf(a), numbersOf(b)];
	for (const [at, number] of one.entries()) {
		const against = other[at] ?? number;
		if (number !== against) return number > against ? a : b;
	}
	return null;
}

export function copyLead(a: CopyFacts, b: CopyFacts): CopyLead | null {
	if (a.day !== null && b.day !== null) {
		const length = Math.min(a.day.length, b.day.length);
		const [one, other] = [a.day.slice(0, length), b.day.slice(0, length)];
		if (one !== other) {
			return { first: one > other ? a.path : b.path, why: "newer" };
		}
	}
	const named = laterName(a.path, b.path);
	if (named) return { first: named, why: "newer" };
	const [small, large] = a.size <= b.size ? [a, b] : [b, a];
	if (large.size >= small.size * LONGER) {
		return { first: large.path, why: "longer" };
	}
	if (Math.abs(a.changedAt - b.changedAt) >= DAY_MS) {
		return { first: a.changedAt > b.changedAt ? a.path : b.path, why: "newer" };
	}
	return null;
}
