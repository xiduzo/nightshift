import { inFolders } from "../../files";
import {
	fuseDepth,
	fuseHits,
	hitLimit,
	type KnowledgeHit,
	type KnowledgeSearchMode,
	type MeaningHit,
	matchQuery,
	queryTerms,
	rareTerms,
	SECTION_CANDIDATES,
	sectionStart,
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
		| "wordShares"
		| "vectorsFor"
		| "fileAt"
		| "section"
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
		const depth = fuseDepth(limit);
		const on = mode !== "words" && (await ports.meaningOn(projectId));
		return ports.index.healing(async () => {
			await ports.refresh({ projectId });
			let words: WordsHit[] = [];
			if (mode !== "meaning") {
				const all = matchQuery(terms, "all");
				words = byWords(ports, projectId, all, depth, folders);
				if (words.length === 0 && terms.length > 1) {
					const rare = rareTerms(terms, ports.index.wordShares(terms));
					const any = matchQuery(rare, "any");
					words = byWords(ports, projectId, any, depth, folders);
				}
			}
			const meant = on
				? await byMeaning(ports, projectId, text.trim(), depth, folders)
				: [];
			return fuseHits({
				words,
				meant,
				floor: ports.meaning.current()?.floor ?? 0,
				limit,
				keep: (path) => !folders || inFolders(path, folders),
			});
		});
	};

function byWords(
	ports: SearchKnowledgePorts,
	projectId: string,
	match: string,
	limit: number,
	folders?: readonly string[],
): WordsHit[] {
	const rows = ports.index.sectionsWithWords(
		projectId,
		match,
		SECTION_CANDIDATES,
		folders,
	);
	const out: WordsHit[] = [];
	const seen = new Set<string>();
	for (const row of rows) {
		if (seen.has(row.path)) continue;
		seen.add(row.path);
		out.push({
			path: row.path,
			title: row.title,
			heading: row.heading,
			line: row.line,
			page: row.page,
			snippet: snippetParts(row.snippet),
		});
		if (out.length >= limit) break;
	}
	return out;
}

async function byMeaning(
	ports: SearchKnowledgePorts,
	projectId: string,
	text: string,
	limit: number,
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
	const out: MeaningHit[] = [];
	const seen = new Set<string>();
	for (const [doc, similarity] of found) {
		const path = String(doc.metadata.path ?? "");
		if (seen.has(path)) continue;
		const f = index.fileAt(projectId, path);
		if (!f) continue;
		seen.add(path);
		const section = index.section(f.id, String(doc.metadata.section_id));
		out.push({
			similarity,
			path,
			title: f.title,
			heading: section?.heading ?? null,
			line: section?.line ?? 1,
			page: section?.page ?? null,
			snippet: sectionStart(
				section?.text ?? doc.pageContent.slice(f.title.length + 2),
			),
		});
		if (out.length >= limit) break;
	}
	return out;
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
