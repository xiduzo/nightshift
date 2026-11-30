import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import type { RunStreamItem } from "../../../read";
import type { RunViews } from "./ports";

export type WatchRunPorts = {
	views: Pick<RunViews, "watch">;
	openRun: Access["openRun"];
};

export type WatchRun = {
	runId: string;
	spaceId?: string;
	afterSeq?: number;
	signal: AbortSignal;
};

export const watchRun =
	(ports: WatchRunPorts) =>
	async (
		actor: Actor,
		request: WatchRun,
	): Promise<AsyncGenerator<RunStreamItem>> => {
		const { afterSeq, signal, ...which } = request;
		const { run } = await ports.openRun(actor, which);
		return ports.views.watch(run, signal, afterSeq ?? 0);
	};
