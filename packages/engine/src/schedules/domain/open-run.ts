import type { RunStatus } from "../../run-status";
import type { ScheduleHistory } from "./schedule-history";

export const OVERLAP_LOOKBACK = 5;

const OPEN_STATUSES: readonly RunStatus[] = ["running", "waiting", "sleeping"];

export type OpenRun = { runId: string; status: RunStatus };

export async function openRunOf(
	history: ScheduleHistory | undefined,
	statusOf: (runId: string) => Promise<RunStatus | null>,
): Promise<OpenRun | null> {
	for (const runId of (history?.runIds ?? [])
		.slice(-OVERLAP_LOOKBACK)
		.reverse()) {
		const status = await statusOf(runId);
		if (status && OPEN_STATUSES.includes(status)) return { runId, status };
	}
	return null;
}

export function openRunSkipWords(open: OpenRun): string {
	return `An earlier run of this schedule is still ${open.status}.`;
}

export function openRunRefusalWords(open: OpenRun): string {
	return `An earlier run of this schedule is still ${open.status}. Wait for it to end, or stop it.`;
}
