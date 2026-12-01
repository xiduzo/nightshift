import { now as timeNow } from "@nightshift/time";
import type { Access } from "../../access";
import type { Actor } from "../../contract";
import type { KnowledgeReader } from "../files";
import type { PageReaders } from "../readers";
import type { KnowledgeReconciler } from "../sync";
import { timerWait } from "./adapters/out/timer-wait";
import { listFillingFlows } from "./application/list-filling-flows";
import { listKnowledgeSources } from "./application/list-knowledge-sources";
import type { SourcesSpace } from "./application/ports";
import { removeKnowledgeSource } from "./application/remove-knowledge-source";
import { saveKnowledgeSource } from "./application/save-knowledge-source";
import { syncKnowledgeSource } from "./application/sync-knowledge-source";
import type { KnowledgeSync, SourceRun } from "./domain/syncs";

export type SourcesDeps = {
	access: Pick<Access, "openSpace" | "mayAct">;
	files: Pick<KnowledgeReader, "listing">;
	reconciler: Pick<KnowledgeReconciler, "removeFolder">;
	readers: Pick<PageReaders, "ready">;
	device: { id: string; name: string };
	now?: () => number;
};

export type KnowledgeSources<Run extends SourceRun = SourceRun> = {
	list: ReturnType<typeof listKnowledgeSources>;
	syncs(
		actor: Actor,
		request: { spaceId: string; projectId: string },
	): Promise<KnowledgeSync[]>;
	save: ReturnType<typeof saveKnowledgeSource>;
	remove: ReturnType<typeof removeKnowledgeSource>;
	sync: ReturnType<typeof syncKnowledgeSource<Run>>;
};

export type Sources = {
	sourcesIn<Run extends SourceRun>(
		space: SourcesSpace<Run>,
	): KnowledgeSources<Run>;
};

export function wireSources(deps: SourcesDeps): Sources {
	const { files, reconciler, readers, device } = deps;
	const wait = timerWait();
	const now = deps.now ?? timeNow;
	return {
		sourcesIn<Run extends SourceRun>(space: SourcesSpace<Run>) {
			const { access } = deps;
			const fillingFlows = listFillingFlows({
				access,
				space,
				device,
				wait,
				now,
			});
			return {
				list: listKnowledgeSources({ access, files, readers, fillingFlows }),
				syncs: async (actor, request) =>
					(await fillingFlows(actor, request)).syncs,
				save: saveKnowledgeSource({ access, space, device }),
				remove: removeKnowledgeSource({ access, space, reconciler }),
				sync: syncKnowledgeSource({ access, space }),
			};
		},
	};
}
