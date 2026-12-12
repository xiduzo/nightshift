import { endAgentProcesses, killAgentProcesses } from "@nightshift/agents";

const STOP_GRACE_MS = 5_000;
const STOP_WITHIN_MS = STOP_GRACE_MS + 2_000;
export function stopWithAgents(
	stopSlots: () => Promise<void>,
): () => Promise<void> {
	return async () => {
		const ended = Promise.race([
			endAgentProcesses(STOP_GRACE_MS),
			Bun.sleep(STOP_WITHIN_MS),
		]);
		try {
			await stopSlots();
		} finally {
			await ended;
			killAgentProcesses();
		}
	};
}
