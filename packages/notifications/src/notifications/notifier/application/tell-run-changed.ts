import type { GateTracker } from "../domain/gate-tracker";
import type { CloseNotice } from "./close-notice";

export type TellRunChangedPorts = {
	gates: Pick<GateTracker, "recheck">;
	close(notice: CloseNotice): Promise<void>;
};

export type TellRunChanged = { spaceId: string; runId: string };

export const tellRunChanged =
	(ports: TellRunChangedPorts) =>
	async ({ spaceId, runId }: TellRunChanged): Promise<void> => {
		const { closed } = await ports.gates.recheck(spaceId, runId);
		for (const key of closed) await ports.close({ spaceId, key });
	};
