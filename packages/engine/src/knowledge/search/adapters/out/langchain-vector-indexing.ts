import { Document } from "@langchain/core/documents";
import { index } from "@langchain/core/indexing";
import type { SearchStore } from "../../../../search-index";
import type { VectorIndexing } from "../../application/ports";
import { embedText } from "../../domain/sections";

const EMBED_BATCH = 32;

export function langchainVectorIndexing(
	store: Pick<SearchStore, "vectorsFor" | "recordsOf">,
): VectorIndexing {
	return {
		async index(projectId, model, sections) {
			await index({
				docsSource: sections.map(
					(section) =>
						new Document({
							pageContent: embedText(
								section.title,
								section.heading_path,
								section.text,
							),
							metadata: { path: section.path, section_id: section.section_id },
						}),
				),
				recordManager: store.recordsOf(projectId),
				vectorStore: store.vectorsFor(projectId, model),
				options: {
					cleanup: "full",
					sourceIdKey: "path",
					batchSize: EMBED_BATCH,
				},
			});
		},
	};
}
