import { createHash } from "node:crypto";
import { ACCEPTED_LEARNINGS_DIR } from "@nightshift/flows";
import type { Description } from "./describe";
import type { KnowledgeFile } from "./paths";

export const INDEX_BYTES = 8 * 1024;
const MAX_SENTENCE = 100;
const ABOUT_WORDS = 12;
const MIN_ABOUT_WORD = 5;
const STAMP = /<!-- stamp ([0-9a-f]+) -->/;
const MAP_VERSION = "2";
const SHORT = "In short: ";
const SHORT_LINE = /^In short: (.+)\.$/m;
const SHORT_CHARS = 520;
const SHORT_SHARE = 15;
const SHORT_TITLE_CHARS = 32;
const SHORT_TITLES = 4;
const TOP = "top of the folder";

const IMAGES = new Set([
	".png",
	".jpg",
	".jpeg",
	".gif",
	".webp",
	".svg",
	".bmp",
	".tif",
	".tiff",
	".heic",
	".avif",
	".ico",
]);
const DATA = new Set([
	".json",
	".jsonl",
	".ndjson",
	".csv",
	".tsv",
	".yaml",
	".yml",
	".xml",
	".toml",
]);

export type WrittenIndex = { mtimeMs: number; text: string };

type Rest = { images: number; data: number; other: number };

type Detail = "lines" | "names" | "count";

type Block = {
	dir: string;
	documents: { name: string; description: Description }[];
	folders: number;
	rest: Rest;
	detail: Detail;
};

export const isKeptNote = (path: string) =>
	path.startsWith(`${ACCEPTED_LEARNINGS_DIR}/`);

function stampOf(files: readonly KnowledgeFile[]): string {
	const hash = createHash("sha256").update(MAP_VERSION).update("\0");
	for (const file of files) hash.update(file.path).update("\0");
	return hash.digest("hex").slice(0, 12);
}

export function indexIsStale(
	written: WrittenIndex | null,
	files: readonly KnowledgeFile[],
	newest: number,
	intro: string,
): boolean {
	return (
		written === null ||
		newest > written.mtimeMs ||
		!written.text.includes(intro) ||
		STAMP.exec(written.text)?.[1] !== stampOf(files)
	);
}

const dirOf = (path: string) =>
	path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";

const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);

const topOf = (path: string) =>
	path.includes("/") ? path.slice(0, path.indexOf("/")) : "";

function kindOf(path: string): keyof Rest {
	const name = nameOf(path);
	const dot = name.lastIndexOf(".");
	const extension = dot <= 0 ? "" : name.slice(dot).toLowerCase();
	return IMAGES.has(extension)
		? "images"
		: DATA.has(extension)
			? "data"
			: "other";
}

const counted = (count: number, one: string, many: string) =>
	`${count} ${count === 1 ? one : many}`;

function restWords(rest: Rest): string[] {
	return [
		rest.images > 0 ? counted(rest.images, "image", "images") : "",
		rest.data > 0 ? counted(rest.data, "data file", "data files") : "",
		rest.other > 0 ? counted(rest.other, "other file", "other files") : "",
	].filter((part) => part !== "");
}

function blocksOf(
	files: readonly KnowledgeFile[],
	documents: ReadonlyMap<string, Description>,
): Block[] {
	const blocks = new Map<string, Block>();
	const blockAt = (dir: string) => {
		const made = blocks.get(dir) ?? {
			dir,
			documents: [],
			folders: 1,
			rest: { images: 0, data: 0, other: 0 },
			detail: "lines" as const,
		};
		blocks.set(dir, made);
		return made;
	};
	for (const file of files) {
		const description = documents.get(file.path);
		if (description) {
			blockAt(dirOf(file.path)).documents.push({
				name: nameOf(file.path),
				description,
			});
		}
	}
	for (const file of files) {
		if (documents.has(file.path)) continue;
		let dir = dirOf(file.path);
		while (dir !== "" && !blocks.has(dir)) dir = dirOf(dir);
		const block = dir === "" ? blockAt(topOf(file.path)) : blockAt(dir);
		block.rest[kindOf(file.path)]++;
	}
	return [...blocks.values()].sort((a, b) => a.dir.localeCompare(b.dir));
}

function documentLine(name: string, { title, sentence }: Description): string {
	const short =
		sentence.length > MAX_SENTENCE
			? `${sentence.slice(0, MAX_SENTENCE - 1)}…`
			: sentence;
	return `- \`${name}\`: ${title}${short ? `. ${short}` : ""}`;
}

function blockText(block: Block): string {
	const { documents, rest, detail } = block;
	const heading = `## ${block.dir === "" ? "Top of the folder" : `${block.dir}/`}`;
	const also = restWords(rest);
	if (documents.length === 0) return `${heading}\n${also.join(", ")}.`;
	const count = counted(documents.length, "document", "documents");
	const inFolders = block.folders > 1 ? ` in ${block.folders} folders` : "";
	const first = documents[0]?.name ?? "";
	const last = documents.at(-1)?.name ?? "";
	const body =
		detail === "lines"
			? documents.map((d) => documentLine(d.name, d.description)).join("\n")
			: detail === "names"
				? `${count}: ${documents.map((d) => `\`${d.name}\``).join(", ")}`
				: documents.length === 1
					? `${count}${inFolders}: \`${first}\``
					: `${count}${inFolders}, from \`${first}\` to \`${last}\`${aboutWords(documents)}`;
	const tail =
		also.length === 0
			? detail === "count"
				? "."
				: ""
			: detail === "lines"
				? `\nAlso ${also.join(", ")}.`
				: `. Also ${also.join(", ")}.`;
	return `${heading}\n${body}${tail}`;
}

function aboutWords(documents: Block["documents"]): string {
	const seen = new Map<string, number>();
	for (const { description } of documents) {
		const words = new Set(
			description.title
				.toLowerCase()
				.split(/[^\p{L}\p{N}]+/u)
				.filter((word) => word.length >= MIN_ABOUT_WORD),
		);
		for (const word of words) seen.set(word, (seen.get(word) ?? 0) + 1);
	}
	const top = [...seen]
		.filter(([, count]) => count > 1)
		.sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
		.slice(0, ABOUT_WORDS)
		.map(([word]) => word);
	return top.length === 0 ? "" : `. Often about: ${top.join(", ")}`;
}

const bytesOf = (text: string) => Buffer.byteLength(text) + 2;

function rolledUp(blocks: readonly Block[], top: string): Block {
	const rest = { images: 0, data: 0, other: 0 };
	for (const block of blocks) {
		rest.images += block.rest.images;
		rest.data += block.rest.data;
		rest.other += block.rest.other;
	}
	return {
		dir: top,
		documents: blocks.flatMap((block) =>
			block.documents.map((d) => ({
				...d,
				name: `${block.dir.slice(top.length + 1)}/${d.name}`.replace(/^\//, ""),
			})),
		),
		folders: blocks.length,
		rest,
		detail: "count",
	};
}

function sizes(blocks: readonly Block[]) {
	const known = new Map<Block, Partial<Record<Detail, number>>>();
	const sized = (block: Block, detail: Detail) => {
		const of = known.get(block) ?? {};
		known.set(block, of);
		of[detail] ??= bytesOf(blockText({ ...block, detail }));
		return of[detail];
	};
	const total = (all: readonly Block[]) =>
		all.reduce((sum, block) => sum + sized(block, block.detail), 0);
	return { sized, total, start: total(blocks) };
}

function lessDetail(
	blocks: readonly Block[],
	from: Detail,
	to: Detail,
	over: number,
	sized: (block: Block, detail: Detail) => number,
): number {
	const largestFirst = blocks
		.filter((block) => block.documents.length > 0 && block.detail === from)
		.sort((a, b) => sized(b, from) - sized(a, from));
	let left = over;
	for (const block of largestFirst) {
		if (left <= 0) break;
		block.detail = to;
		left -= sized(block, from) - sized(block, to);
	}
	return left;
}

function fitted(blocks: Block[], budget: number): Block[] {
	const { sized, total, start } = sizes(blocks);
	let over = lessDetail(blocks, "lines", "names", start - budget, sized);
	over = lessDetail(blocks, "names", "count", over, sized);
	let fit = blocks;
	if (over > 0) {
		const tops = new Map<string, Block[]>();
		for (const block of fit) {
			const top = topOf(`${block.dir}/`);
			tops.set(top, [...(tops.get(top) ?? []), block]);
		}
		const widestFirst = [...tops]
			.filter(([top, inTop]) => top !== "" && inTop.length > 1)
			.sort(([, a], [, b]) => b.length - a.length);
		for (const [top, inTop] of widestFirst) {
			if (total(fit) <= budget) break;
			const gone = new Set(inTop);
			fit = [...fit.filter((block) => !gone.has(block)), rolledUp(inTop, top)];
		}
		fit.sort((a, b) => a.dir.localeCompare(b.dir));
	}
	let left = budget - total(fit);
	const named = fit
		.filter((block) => block.detail === "names")
		.sort((a, b) => sized(a, "lines") - sized(b, "lines"));
	for (const block of named) {
		const more = sized(block, "lines") - sized(block, "names");
		if (more > left) break;
		block.detail = "lines";
		left -= more;
	}
	return fit;
}

function shortFolders(dirs: readonly string[], limit: number): string[] {
	const size = (names: readonly string[]) =>
		names.reduce((sum, name) => sum + name.length + 3, 0);
	if (size(dirs) <= limit) return [...dirs];
	const tops = [...new Set(dirs.map((dir) => topOf(`${dir}/`)))];
	const fit: string[] = [];
	for (const top of tops) {
		if (size([...fit, top]) > limit) break;
		fit.push(top);
	}
	return fit;
}

function shortText(blocks: readonly Block[], budget: number): string {
	const limit = Math.min(SHORT_CHARS, Math.floor(budget / SHORT_SHARE));
	const titles = new Map<string, string[]>();
	for (const block of blocks) {
		titles.set(block.dir, [
			...new Set(
				block.documents
					.map((d) => d.description.title.replaceAll("`", "").trim())
					.filter((title) => title !== "" && title.length <= SHORT_TITLE_CHARS),
			),
		]);
	}
	const dirs = shortFolders(
		blocks.map((block) => block.dir),
		limit,
	);
	const more = new Set(blocks.map((block) => topOf(`${block.dir}/`))).size;
	const named = (dir: string) => (dir === "" ? TOP : `${dir}/`);
	const shown = new Map<string, string[]>(dirs.map((dir) => [dir, []]));
	let used = dirs.reduce((sum, dir) => sum + named(dir).length + 2, 0);
	for (let round = 0; round < SHORT_TITLES; round++) {
		for (const dir of dirs) {
			const title = titles.get(dir)?.[round];
			if (!title || used + title.length + 2 > limit) continue;
			shown.get(dir)?.push(title);
			used += title.length + 2;
		}
	}
	const parts = dirs.map((dir) => {
		const of = shown.get(dir) ?? [];
		return of.length > 0 ? `${named(dir)} (${of.join("; ")})` : named(dir);
	});
	const left = dirs.length < blocks.length ? more - dirs.length : 0;
	return [
		...parts,
		...(left > 0
			? [`and ${counted(left, "more folder", "more folders")}`]
			: []),
	].join(", ");
}

export function indexHolds(text: string): string {
	return SHORT_LINE.exec(text)?.[1] ?? "";
}

export function indexText(
	files: readonly KnowledgeFile[],
	documents: ReadonlyMap<string, Description>,
	intro: string,
	budget = INDEX_BYTES,
): string {
	const listed = files.filter((file) => !isKeptNote(file.path));
	const kept = files.length - listed.length;
	const rest = { images: 0, data: 0, other: 0 };
	for (const file of listed) {
		if (!documents.has(file.path)) rest[kindOf(file.path)]++;
	}
	const parts = [
		documents.size > 0 ? counted(documents.size, "document", "documents") : "",
		...restWords(rest),
		kept > 0 ? counted(kept, "kept note", "kept notes") : "",
	].filter((part) => part !== "");
	const all = blocksOf(listed, documents);
	const short = all.length > 0 ? `${SHORT}${shortText(all, budget)}.` : "";
	const blocks = fitted(all, budget - (short ? bytesOf(short) : 0));
	const shown: string[] = [];
	let used = 0;
	for (const block of blocks) {
		const text = blockText(block);
		if (used + bytesOf(text) > budget && shown.length > 0) break;
		used += bytesOf(text);
		shown.push(text);
	}
	const hidden = blocks.slice(shown.length);
	const hiddenFiles = hidden.reduce(
		(sum, b) =>
			sum + b.documents.length + b.rest.images + b.rest.data + b.rest.other,
		0,
	);
	return [
		"# Knowledge index",
		"",
		intro,
		"",
		files.length === 0
			? "No files yet."
			: `${counted(files.length, "file", "files")}: ${parts.join(", ")}.`,
		...(short ? ["", short] : []),
		...(kept > 0
			? [
					"",
					`## ${ACCEPTED_LEARNINGS_DIR}/`,
					`${counted(kept, "kept note", "kept notes")}. A step gets the ones for its work. Search finds the others.`,
				]
			: []),
		...shown.flatMap((text) => ["", text]),
		...(hidden.length > 0
			? [
					"",
					`${counted(hidden.length, "more folder", "more folders")} with ${counted(hiddenFiles, "file", "files")} do not fit on this map. Search for what they hold.`,
				]
			: []),
		"",
		`<!-- stamp ${stampOf(files)} -->`,
		"",
	].join("\n");
}
