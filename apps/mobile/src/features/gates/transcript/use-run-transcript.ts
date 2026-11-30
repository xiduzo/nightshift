import {
	type EntryFold,
	type RunStreamConnection,
	type TranscriptEntry,
	useLiveRun,
} from "@nightshift/client";

import { useSignedIn } from "@/features/access";
import { useWhileFocused } from "@/shared/refresh";

const MAX_ENTRIES = 5000;

const NEWEST: EntryFold<TranscriptEntry[]> = {
	empty: () => [],
	add: (kept, entries) => [...kept, ...entries].slice(-MAX_ENTRIES),
};

export function useRunTranscript(runId: string): {
	entries: TranscriptEntry[];
	connection: RunStreamConnection;
} {
	const { host } = useSignedIn();
	const { entries, connection } = useLiveRun(host, runId, {
		entries: NEWEST,
		flushMs: 150,
		...useWhileFocused(),
	});
	return { entries, connection };
}
