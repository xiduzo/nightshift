import type { WaitReason } from "../../../log";
import type { Turns } from "../../walk";
import type { Waits } from "./ports";

export type WakeSleepingRunsPorts = {
	waits: Pick<Waits, "sleeping">;
	turns: Pick<Turns, "take">;
};

export const wakeSleepingRuns =
	(ports: WakeSleepingRunsPorts) =>
	async (reason: WaitReason): Promise<void> => {
		for (const [runId, sleep] of await ports.waits.sleeping()) {
			if (sleep?.reason !== reason) continue;
			ports.turns
				.take(runId, { kind: "wake", early: true, by: "daemon" })
				.catch(() => {});
		}
	};
