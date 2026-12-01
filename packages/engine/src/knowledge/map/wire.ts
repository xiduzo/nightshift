import { now as timeNow } from "@nightshift/time";
import type { Access } from "../../access";
import type { Learnings } from "../learnings";
import type { KnowledgeSearch } from "../search";
import type { KnowledgeDocuments, KnowledgeReconciler } from "../sync";
import { fsNotTopicsFile } from "./adapters/out/fs-not-topics-file";
import { drawMap } from "./application/draw-map";
import { markNotTopic } from "./application/mark-not-topic";
import type { AskedQuestions } from "./application/ports";
import { createMapMemo } from "./domain/memo";

export type MapDeps = {
	access: Pick<Access, "openSpace">;
	folders: {
		folder(projectId: string): string;
		ensure(projectId: string): Promise<string>;
	};
	documents: Pick<KnowledgeDocuments, "open">;
	index: Pick<KnowledgeSearch, "mapStamp" | "forMap">;
	learnings: Pick<Learnings, "waiting">;
	asked: AskedQuestions;
	holds: Pick<KnowledgeReconciler, "startStep">;
	now?: () => number;
};

export type KnowledgeMaps = {
	map: ReturnType<typeof drawMap>;
	markNotTopic: ReturnType<typeof markNotTopic>;
};

export function wireMap(deps: MapDeps): KnowledgeMaps {
	const notTopics = fsNotTopicsFile(deps.folders);
	return {
		map: drawMap({
			access: deps.access,
			documents: deps.documents,
			index: deps.index,
			asked: deps.asked,
			learnings: deps.learnings,
			notTopics,
			memo: createMapMemo(),
		}),
		markNotTopic: markNotTopic({
			access: deps.access,
			notTopics,
			holds: deps.holds,
			now: deps.now ?? timeNow,
		}),
	};
}
