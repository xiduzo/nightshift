import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import { isReadable } from "../../files";
import type { Learnings } from "../../learnings";
import type { KnowledgeSearch } from "../../search";
import type { KnowledgeDocuments } from "../../sync";
import { type KnowledgeMap, knowledgeMapOf, MAP_LIMITS } from "../domain/map";
import type { MapMemo } from "../domain/memo";
import { parseNotTopics } from "../domain/not-topics";
import type { AskedQuestions, NotTopicsFile } from "./ports";

export type DrawMapPorts = {
	access: Pick<Access, "openSpace">;
	documents: Pick<KnowledgeDocuments, "open">;
	index: Pick<KnowledgeSearch, "mapStamp" | "forMap">;
	asked: AskedQuestions;
	learnings: Pick<Learnings, "waiting">;
	notTopics: Pick<NotTopicsFile, "read">;
	memo: MapMemo;
};

export type DrawMap = { spaceId: string; projectId: string };

export const drawMap =
	(ports: DrawMapPorts) =>
	async (
		actor: Actor,
		{ spaceId, projectId }: DrawMap,
	): Promise<KnowledgeMap> => {
		await ports.access.openSpace(actor, { spaceId });
		const [listed, stamp, asked, waiting, marked] = await Promise.all([
			ports.documents.open(projectId).then((document) => document.entries()),
			ports.index.mapStamp(projectId),
			ports.asked.asked(actor, { spaceId, projectId }),
			ports.learnings.waiting(actor, { spaceId, projectId, onlyHere: true }),
			ports.notTopics.read(projectId).then(parseNotTopics),
		]);
		const spaceFiles = [...listed.keys()].filter(isReadable);
		const notTopics = marked.map(({ word }) => word);
		return ports.memo(
			projectId,
			[
				stamp,
				spaceFiles,
				asked.map(({ query, hits }) => [query, hits.map((hit) => hit.path)]),
				waiting.map(({ id, notes }) => [id, notes]),
				notTopics,
			],
			async () => {
				const index = await ports.index.forMap(projectId, MAP_LIMITS);
				return knowledgeMapOf({
					files: [...spaceFiles, ...index.files],
					read: index.read,
					filesLeftOut: index.filesLeftOut,
					vectors: index.vectors,
					closeAt: index.closeAt,
					asked,
					learnings: waiting,
					notTopics,
				});
			},
		);
	};
