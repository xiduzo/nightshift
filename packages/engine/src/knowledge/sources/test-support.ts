import type { KnowledgeListing } from "../files";
import type { SourcesSpace } from "./application/ports";
import type { SourceRun } from "./domain/syncs";
import { wireSources } from "./wire";

export function knowledgeSources<Run extends SourceRun>(deps: {
	space: SourcesSpace<Run>;
	files: {
		listing(projectId: string): Promise<KnowledgeListing>;
		removeFolder(projectId: string, folder: string): Promise<number>;
	};
	readerReady(): Promise<boolean>;
	device: { id: string; name: string };
}) {
	return wireSources({
		access: { openSpace: async () => {}, mayAct: async () => true },
		files: deps.files,
		reconciler: deps.files,
		readers: { ready: deps.readerReady },
		device: deps.device,
	}).sourcesIn(deps.space);
}
