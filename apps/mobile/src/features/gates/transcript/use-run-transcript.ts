import {
	type RunStreamConnection,
	type TranscriptEntry,
	useLiveRun,
} from "@nightshift/client";

import { useSignedIn } from "@/features/access";
import { RUN_ENTRIES, RUN_FLUSH_MS } from "@/shared/live-run";
import { useWhileFocused } from "@/shared/refresh";

export function useRunTranscript(runId: string): {
	entries: TranscriptEntry[];
	connection: RunStreamConnection;
} {
	const { host } = useSignedIn();
	const { entries, connection } = useLiveRun(host, runId, {
		entries: RUN_ENTRIES,
		flushMs: RUN_FLUSH_MS,
		...useWhileFocused(),
	});
	return { entries: entries.newest, connection };
}
