import type { KnowledgeFile } from "../domain/paths";
import { inFolders } from "../domain/paths";
import type { ViewCopies } from "./ports";
import type { WriteKnowledgeIndex } from "./write-knowledge-index";

export type OpenKnowledgeViewPorts = {
	views: ViewCopies;
	writeIndex(request: WriteKnowledgeIndex): Promise<string>;
};

export type OpenKnowledgeView = {
	source: string;
	files: readonly KnowledgeFile[];
	folders: readonly string[];
};

export type KnowledgeView = {
	path: string;
	holds: string;
	remove(): Promise<void>;
};

export const openKnowledgeView =
	(ports: OpenKnowledgeViewPorts) =>
	async (request: OpenKnowledgeView): Promise<KnowledgeView> => {
		const path = await ports.views.make();
		const remove = () => ports.views.remove(path);
		try {
			for (const file of request.files) {
				if (!inFolders(file.path, request.folders)) continue;
				await ports.views.copy(request.source, path, file);
			}
			const holds = await ports.writeIndex({
				snapshot: await ports.views.scan(path),
			});
			return { path, holds, remove };
		} catch (error) {
			await remove();
			throw error;
		}
	};
