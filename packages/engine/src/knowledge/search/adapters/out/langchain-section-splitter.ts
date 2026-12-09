import { Document } from "@langchain/core/documents";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { isMarkdown } from "../../../../contract";
import type { SectionSplitter } from "../../application/ports";
import {
	emptySection,
	headingsByLine,
	pagesOf,
	placedSection,
	type SectionMetadata,
} from "../../domain/sections";

const CHUNK_SIZE = 1200;
const CHUNK_OVERLAP = 150;

const markdownSplitter = RecursiveCharacterTextSplitter.fromLanguage(
	"markdown",
	{ chunkSize: CHUNK_SIZE, chunkOverlap: CHUNK_OVERLAP },
);
const textSplitter = new RecursiveCharacterTextSplitter({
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
