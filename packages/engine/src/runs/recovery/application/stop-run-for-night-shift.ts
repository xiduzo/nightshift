import type { Turns } from "../../walk";

export type StopRunForNightShiftPorts = { turns: Pick<Turns, "take"> };

export const stopRunForNightShift =
	(ports: StopRunForNightShiftPorts) =>
	async (runId: string): Promise<void> => {
		await ports.turns.take(runId, { kind: "stop", by: "daemon" });
	};
