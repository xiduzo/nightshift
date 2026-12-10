import { type Aged, aged, inFolders } from "../../files";
import {
	type ContentTerm,
	type CopyFacts,
	type CopyFold,
	contentTerms,
	copyLead,
	type FusedFile,
	type FusedSpot,
	fuseHits,
	gradeWords,
	hitLimit,
	hitOf,
	type KnowledgeHit,
	type KnowledgeSearchMode,
	type KnowledgeSpot,
	type MeaningHit,
	matchQuery,
	nearCopy,
	passage,
	queryTerms,
	SECTION_CANDIDATES,
	sectionStart,
	shingles,
	snippetParts,
	type WordsHit,
} from "../domain/ranking";
import { readinessOf, type VectorStates } from "../domain/vector-states";
import type { MeaningModel, SearchIndex } from "./ports";
import type { KnowledgeRefresh } from "./refresh-search-index";

export type SearchKnowledgePorts = {
	index: Pick<
		SearchIndex,
		| "healing"
		| "sectionsWithWords"
		| "sectionsWithWord"
		| "wordShares"
		| "vectorsFor"
		| "fileAt"
		| "versions"
		| "holdsText"
		| "sectionText"
		| "section"
		| "firstSection"
		| "excerpts"
	>;
	meaning: MeaningModel;
	meaningOn(projectId: string): Promise<boolean>;
	refresh(request: { projectId: string }): Promise<KnowledgeRefresh>;
	states: Pick<VectorStates, "heardReady">;
	queries: { failed: boolean };
};

export type SearchKnowledge = {
	projectId: string;
	text: string;
	limit?: number;
	mode?: KnowledgeSearchMode;
	folders?: readonly string[];
};

const QUERY_TIMEOUT_MS = 15_000;

export const searchKnowledge =
	(ports: SearchKnowledgePorts) =>
	async (request: SearchKnowledge): Promise<KnowledgeHit[]> => {
		const { projectId, text, folders } = request;
		const limit = hitLimit(request.limit);
		const mode = request.mode ?? "both";
		const terms = queryTerms(text);
		if (terms.length === 0) return [];
		const on = mode !== "words" && (await ports.meaningOn(projectId));
		return ports.index.healing(async () => {
			await ports.refresh({ projectId });
			const content = contentTerms(
				terms,
				terms.length > 1 ? ports.index.wordShares(terms) : [],
			);
			const match = matchQuery(content, "any");
			const words =
				mode === "meaning" ? [] : byWords(ports, projectId, content, folders);
			const meant = on
				? await byMeaning(ports, projectId, text.trim(), folders)
				: [];
			const facts = fileFacts(ports, projectId);
			return shownSpots(
				ports,
				match,
				facts,
				fuseHits({
					words,
					meant,
					floor: ports.meaning.current()?.floor ?? 0,
					limit,
					keep: (path) => !folders || inFolders(path, folders),
					fold: copyFold(ports, facts),
				}),
			);
		});
	};

function byWords(
	ports: SearchKnowledgePorts,
	projectId: string,
	content: readonly ContentTerm[],
	folders?: readonly string[],
): WordsHit[] {
	const { index } = ports;
	const rows = index.sectionsWithWords(
		projectId,
		matchQuery(content, "any"),
		SECTION_CANDIDATES,
		folders,
	);
	return gradeWords(
		rows,
		content,
		content.length < 2
			? []
			: content.map(
					(term) => new Set(index.sectionsWithWord(matchQuery([term], "any"))),
				),
	);
}

type FileFacts = {
	copy(path: string): CopyFacts;
	aged(path: string): Aged;
	id(path: string): number;
};

function fileFacts(ports: SearchKnowledgePorts, projectId: string): FileFacts {
	const { index } = ports;
	const kept = <T>(read: (path: string) => T) => {
		const known = new Map<string, T>();
		return (path: string) => {
			if (!known.has(path)) known.set(path, read(path));
			return known.get(path) as T;
		};
	};
	const row = kept((path) => index.fileAt(projectId, path));
	const age = kept((path) => {
		const file = row(path);
		const head = file ? (index.firstSection(file.id)?.text ?? "") : "";
		return aged(path, head, file?.changedAt);
	});
	return {
		aged: age,
		copy(path) {
			const file = row(path);
			const { age: day } = age(path);
			return {
				path,
				day: day && day.of !== "changed" ? day.day : null,
				size: file?.size ?? 0,
				changedAt: file?.changedAt ?? 0,
			};
		},
		id: (path) => row(path)?.id ?? 0,
	};
}

function copyFold(ports: SearchKnowledgePorts, facts: FileFacts): CopyFold {
	const { index } = ports;
	const sets = new WeakMap<FusedSpot, Set<string>>();
	const kin = new Map<string, boolean>();
	const textOf = (spot: FusedSpot) =>
		spot.meant?.text ??
		(spot.word ? index.sectionText(spot.word.id) : null) ??
		"";
	const setOf = (spot: FusedSpot) => {
		const known = sets.get(spot);
		if (known) return known;
		const set = shingles(textOf(spot));
		sets.set(spot, set);
		return set;
	};
	return {
		same: (a, b) => nearCopy(setOf(a), setOf(b)),
		lead: (a, b) => copyLead(facts.copy(a), facts.copy(b)),
		versions: (a, b) => {
			const key = a < b ? `${a}\n${b}` : `${b}\n${a}`;
			const known = kin.get(key);
			if (known !== undefined) return known;
			const are = index.versions(facts.id(a), facts.id(b));
			kin.set(key, are);
			return are;
		},
		holds: (path, spot) => index.holdsText(facts.id(path), textOf(spot)),
	};
}

function shownSpots(
	ports: SearchKnowledgePorts,
	match: string,
	facts: FileFacts,
	files: readonly FusedFile[],
): KnowledgeHit[] {
	const ids = files.flatMap((file) =>
		file.spots.flatMap((spot) => (spot.word ? [spot.word.id] : [])),
	);
	const excerpts = new Map(
		ids.length > 0
			? ports.index.excerpts(match, ids).map((row) => [row.id, row])
			: [],
	);
	const shown = (spot: FusedSpot, first: boolean): KnowledgeSpot[] => {
		const { word, meant } = spot;
		const excerpt = word && excerpts.get(word.id);
		if (word && excerpt) {
			const snippet = snippetParts(excerpt.snippet);
			if (excerpt.inHeading || snippet.some((part) => part.match)) {
				return [
					{
						section: word.heading,
						line: word.line,
						page: word.page,
						snippet,
						text: passage(excerpt.text, snippet),
					},
				];
			}
			const start = first ? ports.index.firstSection(word.fileId) : null;
			return start ? [startOf(start)] : [];
		}
		return meant
			? [startOf({ ...meant, heading: meant.heading, text: meant.text })]
			: [];
	};
	return files.flatMap((file) => {
		const hit = hitOf(
			file,
			file.spots.flatMap((spot, at) => shown(spot, at === 0)),
			file.copies.map(({ path, why, spot }) => {
				const place = spot.word ?? spot.meant;
				return {
					section: place?.heading ?? null,
					line: place?.line ?? 1,
					page: place?.page ?? null,
					snippet: [],
					text: "",
					copy: { path, why },
				};
			}),
			facts.aged(file.path),
		);
		return hit ? [hit] : [];
	});
}

function startOf(section: {
	heading: string | null;
	line: number;
	page: number | null;
	text: string;
}): KnowledgeSpot {
	const snippet = sectionStart(section.text);
	return {
		section: section.heading,
		line: section.line,
		page: section.page,
		snippet,
		text: passage(section.text, snippet),
	};
}

async function byMeaning(
	ports: SearchKnowledgePorts,
	projectId: string,
	text: string,
	folders?: readonly string[],
): Promise<MeaningHit[]> {
	const { index } = ports;
	const meaning = ports.meaning.current();
	if (
		!meaning ||
		(await readinessOf(meaning, ports.states, console.info)) !== "ready"
	) {
		return [];
	}
	const vectors = index.vectorsFor(projectId, meaning);
	if (vectors.count() === 0) return [];
	let vector: number[];
	try {
		vector = await within(
			meaning.embeddings.embedQuery(meaning.query(text)),
			QUERY_TIMEOUT_MS,
		);
		ports.queries.failed = false;
	} catch (error) {
		if (!ports.queries.failed) {
			console.warn(
				"Knowledge search finds by words only: the query's vector did not come.",
				error,
			);
		}
		ports.queries.failed = true;
		return [];
	}
	const found = await vectors.similaritySearchVectorWithScore(
		vector,
		SECTION_CANDIDATES,
		folders
			? (doc) => inFolders(String(doc.metadata.path ?? ""), folders)
			: undefined,
	);
	const files = new Map<string, { id: number; title: string } | null>();
	return found.flatMap(([doc, similarity]) => {
		const path = String(doc.metadata.path ?? "");
		if (!files.has(path)) files.set(path, index.fileAt(projectId, path));
		const f = files.get(path);
		if (!f) return [];
		const section = index.section(f.id, String(doc.metadata.section_id));
		return [
			{
				similarity,
				path,
				title: f.title,
				heading: section?.heading ?? null,
				line: section?.line ?? 1,
				page: section?.page ?? null,
				text: section?.text ?? doc.pageContent.slice(f.title.length + 2),
			},
		];
	});
}

function within<T>(promise: Promise<T>, ms: number): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		const timer = setTimeout(
			() => reject(new Error(`No answer within ${ms} ms.`)),
			ms,
		);
		promise.then(
			(value) => {
				clearTimeout(timer);
				resolve(value);
			},
			(error) => {
				clearTimeout(timer);
				reject(error);
			},
		);
	});
}
