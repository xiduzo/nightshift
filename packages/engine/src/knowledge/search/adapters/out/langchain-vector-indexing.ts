import { Document } from "@langchain/core/documents";
import { index } from "@langchain/core/indexing";
import type { SearchStore } from "../../../../search-index";
import type { VectorIndexing } from "../../application/ports";
import { embedText } from "../../domain/sections";

const EMBED_BATCH = 32;
const GROUPS_PER_READ = 500;

export function langchainVectorIndexing(
	store: Pick<SearchStore, "vectorsFor" | "recordsOf">,
): VectorIndexing {
	return {
		async index(projectId, model, { whole, files, gone, sections }) {
			const recordManager = store.recordsOf(projectId);
			const vectorStore = store.vectorsFor(projectId, model);
			const paths = [...files.map((file) => file.path), ...gone];
			if (!whole && paths.length === 0) return;
			const before = await recordManager.getTime();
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
				recordManager,
				vectorStore,
				options: {
					...(whole ? { cleanup: "full" as const } : {}),
					sourceIdKey: "path",
					batchSize: EMBED_BATCH,
				},
			});
			if (whole) return;
			for (let at = 0; at < paths.length; at += GROUPS_PER_READ) {
				const stale = await recordManager.listKeys({
					before,
					groupIds: paths.slice(at, at + GROUPS_PER_READ),
				});
				if (stale.length === 0) continue;
				await vectorStore.delete({ ids: stale });
				await recordManager.deleteKeys(stale);
			}
		},
	};
}
