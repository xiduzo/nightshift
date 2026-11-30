import { findTopics, type TextOfFile } from "./topics";

export const MAP_LIMITS = {
	maxBytes: 6_000_000,
	maxBytesPerFile: 60_000,
	maxVectors: 4_000,
};

export type MapQuestion = { query: string; hits: readonly { path: string }[] };

export type MapLearning = { id: string; notes: readonly string[] };

export function learningNode(id: string): string {
	return `learning:${id}`;
}

export function questionNode(query: string): string {
	return `question:${query}`;
}

type KnowledgeMapNode = {
	id: string;
	kind: "file" | "topic" | "question" | "learning";
	label: string;
	path: string | null;
	degree: number;
};

type KnowledgeMapEdge = {
	id: string;
	source: string;
	target: string;
	kind: "mentions" | "links" | "found" | "touches" | "close";
};

export type KnowledgeMap = {
	nodes: KnowledgeMapNode[];
	edges: KnowledgeMapEdge[];
	filesLeftOut: number;
	notTopics: string[];
};

type FileVector = { path: string; vector: Float32Array };

type SectionsOfFile = { path: string; sections: string[] };

const LABEL_LENGTH = 60;
const CLOSEST_FILES = 3;
const MAX_CLOSE_FILES = 400;

function textOfSections({ path, sections }: SectionsOfFile): TextOfFile {
	let text = "";
	for (const section of sections) {
		text += text === "" ? section : `\n${withoutOverlap(text, section)}`;
	}
	return { path, text };
}

const OVERLAP_SEARCH = 300;
const OVERLAP_START = 12;

function withoutOverlap(before: string, section: string): string {
	const tail = before.slice(-OVERLAP_SEARCH);
	const start = section.slice(0, OVERLAP_START);
	for (
		let at = tail.indexOf(start);
		at >= 0;
		at = tail.indexOf(start, at + 1)
	) {
		if (section.startsWith(tail.slice(at))) {
			return section.slice(tail.length - at);
		}
	}
	return section;
}

function linksOf(
	text: string,
	byTail: ReadonlyMap<string, string>,
	self: string,
): string[] {
	const found = new Set<string>();
	for (const match of text.matchAll(/\]\(([^)#\s]+)|\[\[([^\]|#]+)/g)) {
		const target = (match[1] ?? match[2] ?? "").replace(/^(?:\.{0,2}\/)+/, "");
		if (target === "" || target.startsWith("http")) continue;
		const path = byTail.get(target);
		if (path && path !== self) found.add(path);
	}
	return [...found];
}

function pathsByTail(paths: readonly string[]): Map<string, string> {
	const byTail = new Map<string, string>();
	const put = (tail: string, path: string) => {
		if (!byTail.has(tail)) byTail.set(tail, path);
	};
	for (const path of paths) {
		const parts = path.split("/");
		for (let from = 0; from < parts.length; from++) {
			const tail = parts.slice(from).join("/");
			put(tail, path);
			if (tail.endsWith(".md")) put(tail.slice(0, -3), path);
		}
	}
	return byTail;
}

function middlesOf(vectors: readonly FileVector[]): Map<string, Float32Array> {
	const middles = new Map<string, Float32Array>();
	for (const { path, vector } of vectors) {
		const known = middles.get(path);
		if (known && known.length !== vector.length) continue;
		const middle = known ?? new Float32Array(vector.length);
		for (let d = 0; d < vector.length; d++) {
			middle[d] = (middle[d] as number) + (vector[d] as number);
		}
		middles.set(path, middle);
	}
	for (const middle of middles.values()) {
		let norm = 0;
		for (const x of middle) norm += x * x;
		norm = Math.sqrt(norm) || 1;
		for (let d = 0; d < middle.length; d++) {
			middle[d] = (middle[d] as number) / norm;
		}
	}
	return middles;
}

function closeFiles(
	vectors: readonly FileVector[],
	closeAt: number,
): [string, string][] {
	const middles = [...middlesOf(vectors)].slice(0, MAX_CLOSE_FILES);
	const near = middles.map(() => [] as { other: number; score: number }[]);
	for (let a = 0; a < middles.length; a++) {
		const left = middles[a]?.[1] as Float32Array;
		for (let b = a + 1; b < middles.length; b++) {
			const right = middles[b]?.[1] as Float32Array;
			if (left.length !== right.length) continue;
			let score = 0;
			for (let d = 0; d < left.length; d++) {
				score += (left[d] as number) * (right[d] as number);
			}
			if (score < closeAt) continue;
			near[a]?.push({ other: b, score });
			near[b]?.push({ other: a, score });
		}
	}
	const closest = near.map(
		(list) =>
			new Set(
				list
					.sort((x, y) => y.score - x.score)
					.slice(0, CLOSEST_FILES)
					.map(({ other }) => other),
			),
	);
	const pairs: [string, string][] = [];
	for (const [a, list] of closest.entries()) {
		for (const b of list) {
			if (a < b && closest[b]?.has(a)) {
				pairs.push([middles[a]?.[0] as string, middles[b]?.[0] as string]);
			}
		}
	}
	return pairs;
}

function fileLabel(path: string): string {
	return (path.split("/").pop() ?? path)
		.replace(/\.[a-z0-9]+$/i, "")
		.replace(/[-_]+/g, " ");
}

export function knowledgeMapOf(input: {
	files: readonly string[];
	read: readonly SectionsOfFile[];
	filesLeftOut: number;
	vectors: readonly FileVector[];
	closeAt: number | null;
	asked: readonly MapQuestion[];
	learnings: readonly MapLearning[];
	notTopics: readonly string[];
}): KnowledgeMap {
	const nodes = new Map<string, KnowledgeMapNode>();
	const edges = new Map<string, KnowledgeMapEdge>();
	const connect = (
		source: string,
		target: string,
		kind: KnowledgeMapEdge["kind"],
	) => {
		const from = nodes.get(source);
		const to = nodes.get(target);
		const id = `${source}->${target}`;
		if (!from || !to || edges.has(id)) return;
		edges.set(id, { id, source, target, kind });
		from.degree += 1;
		to.degree += 1;
	};
	const addNode = (
		id: string,
		kind: KnowledgeMapNode["kind"],
		label: string,
		path: string | null = null,
	) => {
		if (!nodes.has(id)) nodes.set(id, { id, kind, label, path, degree: 0 });
	};

	const paths = [...new Set(input.files)].sort((a, b) => a.localeCompare(b));
	for (const path of paths) {
		addNode(`file:${path}`, "file", fileLabel(path), path);
	}
	const texts = input.read.map(textOfSections);
	const found = findTopics(
		texts,
		new Set(input.notTopics.map((word) => word.toLowerCase())),
	);
	for (const [key, label] of found.topics) {
		addNode(`topic:${key}`, "topic", label);
	}
	const byTail = pathsByTail(paths);
	for (const { path, text } of texts) {
		for (const key of found.ofFile.get(path) ?? []) {
			connect(`file:${path}`, `topic:${key}`, "mentions");
		}
		for (const target of linksOf(text, byTail, path)) {
			connect(`file:${path}`, `file:${target}`, "links");
		}
	}
	if (input.closeAt !== null) {
		for (const [a, b] of closeFiles(input.vectors, input.closeAt)) {
			if (edges.has(`file:${b}->file:${a}`)) continue;
			connect(`file:${a}`, `file:${b}`, "close");
		}
	}
	for (const question of input.asked) {
		const id = questionNode(question.query);
		addNode(id, "question", question.query);
		for (const hit of question.hits) connect(id, `file:${hit.path}`, "found");
	}
	for (const learning of input.learnings) {
		const text = learning.notes.join(" ");
		const touched = found.namedIn(text);
		if (touched.length === 0) continue;
		const id = learningNode(learning.id);
		addNode(
			id,
			"learning",
			text.length > LABEL_LENGTH ? `${text.slice(0, LABEL_LENGTH)}…` : text,
		);
		for (const key of touched) connect(id, `topic:${key}`, "touches");
	}
	return {
		nodes: [...nodes.values()],
		edges: [...edges.values()],
		filesLeftOut: input.filesLeftOut,
		notTopics: [...input.notTopics],
	};
}
