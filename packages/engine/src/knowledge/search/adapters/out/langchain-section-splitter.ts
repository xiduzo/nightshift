import { Document } from "@langchain/core/documents";
import {
	RecursiveCharacterTextSplitter,
	TextSplitter,
} from "@langchain/textsplitters";
import type { RootContent } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmTableFromMarkdown } from "mdast-util-gfm-table";
import { gfmTable } from "micromark-extension-gfm-table";
import { isMarkdown } from "../../../../contract";
import type { SectionSplitter } from "../../application/ports";
import {
	isHeadingOnly,
	type MarkdownBlock,
	packBlocks,
	type SectionPiece,
} from "../../domain/section-blocks";
import {
	emptySection,
	headingsByLine,
	pagesOf,
	placedSection,
	type SectionMetadata,
} from "../../domain/sections";

const CHUNK_SIZE = 1200;
const CHUNK_OVERLAP = 150;
const WHOLE_BLOCK = 3300;
const HARD_LIMIT = 3600;

const textSplitter = new RecursiveCharacterTextSplitter({
	chunkSize: CHUNK_SIZE,
	chunkOverlap: CHUNK_OVERLAP,
});

const FENCE = /^\s*(`{3,}|~{3,})/;

function markdownBlocks(
	lines: readonly string[],
	hard: number,
): MarkdownBlock[] {
	const frontMatter =
		lines[0]?.trimEnd() === "---"
			? lines.findIndex((line, i) => i > 0 && line.trimEnd() === "---")
			: -1;
	const offset = frontMatter + 1;
	const tree = fromMarkdown(lines.slice(offset).join("\n"), {
		extensions: [gfmTable()],
		mdastExtensions: [gfmTableFromMarkdown()],
	});
	const place = (node: RootContent) => ({
		from: (node.position?.start.line ?? 1) + offset,
		to: (node.position?.end.line ?? 1) + offset,
	});
	const fitsWhole = (at: { from: number; to: number }) =>
		lines.slice(at.from - 1, at.to).join("\n").length <= hard;
	const blocksOf = (nodes: readonly RootContent[]): MarkdownBlock[] =>
		nodes.flatMap((node): MarkdownBlock[] => {
			const at = place(node);
			switch (node.type) {
				case "heading":
					return [{ kind: "heading", level: node.depth, ...at }];
				case "table":
					return [{ kind: "table", ...at }];
				case "code": {
					const fenced = FENCE.test(lines[at.from - 1] ?? "");
					return [{ kind: fenced ? "fence" : "text", ...at }];
				}
				case "list":
					return blocksOf(node.children);
				case "listItem":
					return fitsWhole(at)
						? [{ kind: "item", ...at }]
						: blocksOf(node.children);
				case "blockquote":
					return fitsWhole(at)
						? [{ kind: "text", ...at }]
						: blocksOf(node.children);
				default:
					return [{ kind: "text", ...at }];
			}
		});
	return [
		...(offset > 0
			? [{ kind: "heading" as const, level: 0, from: 1, to: offset }]
			: []),
		...blocksOf(tree.children),
	];
}

class MarkdownBlockSplitter extends TextSplitter {
	async pieces(text: string): Promise<SectionPiece[]> {
		const lines = text.split("\n");
		const packed = packBlocks(lines, markdownBlocks(lines, WHOLE_BLOCK), {
			size: this.chunkSize,
			whole: WHOLE_BLOCK,
			hard: HARD_LIMIT,
			overlap: this.chunkOverlap,
		});
		const out: SectionPiece[] = [];
		for (const piece of packed) {
			if (piece.text.length <= HARD_LIMIT) out.push(piece);
			else out.push(...(await cutLong(piece)));
		}
		return out;
	}

	async splitText(text: string): Promise<string[]> {
		return (await this.pieces(text)).map((piece) => piece.text);
	}

	override async createDocuments(
		texts: string[],
		metadatas: Record<string, unknown>[] = [],
	): Promise<Document[]> {
		const out: Document[] = [];
		for (const [i, text] of texts.entries()) {
			for (const piece of await this.pieces(text)) {
				const to = piece.line + piece.text.split("\n").length - 1;
				out.push(
					new Document({
						pageContent: piece.text,
						metadata: {
							...metadatas[i],
							loc: { lines: { from: piece.line, to } },
						},
					}),
				);
			}
		}
		return out;
	}
}

async function cutLong(piece: SectionPiece): Promise<SectionPiece[]> {
	const out: SectionPiece[] = [];
	let from = 0;
	let line = piece.line;
	for (const text of await textSplitter.splitText(piece.text)) {
		const at = piece.text.indexOf(text, from);
		if (at !== -1) {
			line = piece.line + piece.text.slice(0, at).split("\n").length - 1;
			from = at + 1;
		}
		const before = out.at(-1);
		if (before && isHeadingOnly(before.text)) {
			before.text = `${before.text}\n\n${text}`;
		} else {
			out.push({ line, text });
		}
	}
	return out;
}

const markdownSplitter = new MarkdownBlockSplitter({
	chunkSize: CHUNK_SIZE,
	chunkOverlap: CHUNK_OVERLAP,
});

export function langchainSectionSplitter(): SectionSplitter {
	return {
		async split(path, content) {
			const pages = pagesOf(content);
			if (pages.length === 0) return [new Document(emptySection(path))];
			const markdown = isMarkdown(path);
			const splitter = markdown ? markdownSplitter : textSplitter;
			const out: Document<SectionMetadata>[] = [];
			for (const { text, page } of pages) {
				const headings = markdown ? headingsByLine(text) : [];
				for (const piece of await splitter.createDocuments([text])) {
					const loc = piece.metadata.loc as
						| { lines?: { from?: number } }
						| undefined;
					const line = Math.max(1, loc?.lines?.from ?? 1);
					out.push(
						new Document(
							placedSection(path, piece.pageContent, { line, page }, headings),
						),
					);
				}
			}
			return out;
		},
	};
}
