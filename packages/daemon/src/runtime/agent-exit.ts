import {
	endAgentProcesses,
	endAgentProcessesNow,
	killAgentProcesses,
} from "@nightshift/agents";

const STOP_GRACE_MS = 5_000;
const STOP_WITHIN_MS = STOP_GRACE_MS + 2_000;
const EXIT_GRACE_MS = 2_000;

type Kept = { nightshiftAgentExit?: { atExit: boolean } };

const kept = globalThis as Kept;
kept.nightshiftAgentExit ??= { atExit: false };
const state = kept.nightshiftAgentExit;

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

export function killAgentsAtExit(): void {
	if (state.atExit) return;
	state.atExit = true;
	process.on("exit", killAgentProcesses);
}

export function exitAfterAgents(code: number): void {
	try {
		endAgentProcessesNow(EXIT_GRACE_MS);
	} finally {
		process.exit(code);
	}
}
