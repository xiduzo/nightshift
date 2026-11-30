import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import type { RunFile } from "../domain/run-files";
import type { RunFolderFiles } from "./ports";

export type ReadRunFilePorts = {
	access: Pick<Access, "openRun">;
	folders: Pick<RunFolderFiles, "file">;
};

export type ReadRunFile = { runId: string; spaceId?: string; path: string };

export const readRunFile =
	(ports: ReadRunFilePorts) =>
	async (
		actor: Actor,
		request: ReadRunFile,
	): Promise<{ file: RunFile; path: string } | null> => {
		const { runId, spaceId } = request;
		await ports.access.openRun(actor, { runId, spaceId });
		return ports.folders.file(runId, request.path);
	};
