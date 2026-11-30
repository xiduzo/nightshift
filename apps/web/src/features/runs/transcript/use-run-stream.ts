import { type EntryFold, useLiveRun } from "@nightshift/client";

import { client, orpc } from "@/shared/api";
import { applyEntries } from "./transcript";
import { emptyRunTranscript, type RunTranscript } from "./transcript-state";

const BY_STEP: EntryFold<RunTranscript> = {
	empty: () => emptyRunTranscript,
	add: applyEntries,
};

export function useRunStream(runId: string) {
	const { entries, ...live } = useLiveRun({ client, orpc }, runId, {
		entries: BY_STEP,
	});
	return { ...live, transcript: entries };
}
