import type { CommandKnowledge } from "../../../contract";
import type { KnowledgeFolders } from "../../files";
import type { PageReaders, ReaderSecret } from "../../readers";
import type { KnowledgeReconciler } from "../../sync";
import type { StepBrief } from "./ports";

export type OpenCommandKnowledgePorts = {
	holds: Pick<KnowledgeReconciler, "startStep">;
	folders: Pick<KnowledgeFolders, "folder" | "ensure">;
	brief: Pick<StepBrief, "env">;
	readers?: Pick<PageReaders, "forStep">;
};

export type OpenCommandKnowledge = { projectId: string; secret?: ReaderSecret };

export const openCommandKnowledge =
	(ports: OpenCommandKnowledgePorts) =>
	async ({
		projectId,
		secret,
	}: OpenCommandKnowledge): Promise<CommandKnowledge> => {
		const hold = await ports.holds.startStep(projectId);
		const path = ports.folders.folder(projectId);
		const made = await ports.folders
			.ensure(projectId)
			.then(() => true)
			.catch(() => false);
		if (!made) return { env: {}, done: hold.done };
		const pages = await pageReader(
			ports,
			projectId,
			secret ?? (async () => undefined),
		);
		return {
			env: { ...ports.brief.env(path), ...pages?.env },
			async done() {
				try {
					await pages?.close();
				} finally {
					await hold.done();
				}
			},
		};
	};

async function pageReader(
	ports: Pick<OpenCommandKnowledgePorts, "readers">,
	projectId: string,
	secret: ReaderSecret,
) {
	try {
		return (await ports.readers?.forStep(projectId, secret)) ?? null;
	} catch (error) {
		console.warn("The page reader of the step did not open:", error);
		return null;
	}
}
