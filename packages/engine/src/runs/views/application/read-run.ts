import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import type { RunDetail } from "../../../read";
import type { PrivatePaths, RunViews } from "./ports";

export type ReadRunPorts = {
	views: Pick<RunViews, "getRun">;
	paths: PrivatePaths;
	openRun: Access["openRun"];
};

export type ReadRun = { runId: string; spaceId?: string };

export const readRun =
	(ports: ReadRunPorts) =>
	async (actor: Actor, request: ReadRun): Promise<RunDetail> => {
		const { run } = await ports.openRun(actor, request);
		const shown = await ports.paths.for(run.spaceId, actor);
		return shown(await ports.views.getRun(run));
	};
