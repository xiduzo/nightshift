import { type LiveRun, useLiveRun } from "@nightshift/client";

import { useSignedIn } from "@/features/access";
import { useInFront } from "@/shared/in-front";
import { RUN_ENTRIES, RUN_FLUSH_MS, type RunEntries } from "@/shared/live-run";
import { useWhileFocused } from "@/shared/refresh";

export type PhoneLiveRun = LiveRun<RunEntries>;

export function usePhoneLiveRun(runId: string): PhoneLiveRun {
	const { host } = useSignedIn();
	const inFront = useInFront();
	return useLiveRun(host, runId, {
		entries: RUN_ENTRIES,
		paused: !inFront,
		flushMs: RUN_FLUSH_MS,
		...useWhileFocused(),
	});
}
