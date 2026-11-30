import { keptWorkGone as gone, KEPT_WORK_GONE } from "../domain/kept-work";
import type { RemovalLog } from "./ports";

export type KeptWorkGonePorts = {
	removalLog: Pick<RemovalLog, "removals">;
};

export type KeptWorkOf = { id: string; projectId: string };

export const keptWorkGone =
	(ports: KeptWorkGonePorts) =>
	async (run: KeptWorkOf): Promise<string | null> => {
		const removals = await ports.removalLog.removals(run.projectId);
		const ofRun = removals.filter((removal) => removal.runId === run.id);
		return gone(ofRun) ? KEPT_WORK_GONE : null;
	};
