import {
	type AgentMessages,
	applyAgentMessages,
	applyStepChanges,
	type EntryFold,
	type LiveRun,
	type StepChanges,
	useLiveRun,
} from "@nightshift/client";

import { useSignedIn } from "@/features/access";
import { useInFront } from "@/shared/in-front";
import { useWhileFocused } from "@/shared/refresh";

type RunEntries = {
	messages: AgentMessages;
	changes: StepChanges;
};

const ENTRIES: EntryFold<RunEntries> = {
	empty: () => ({ messages: new Map(), changes: new Map() }),
	add: (kept, entries) => {
		const messages = applyAgentMessages(kept.messages, entries);
		const changes = applyStepChanges(kept.changes, entries);
		return messages === kept.messages && changes === kept.changes
			? kept
			: { messages, changes };
	},
};

export type PhoneLiveRun = LiveRun<RunEntries>;

export function usePhoneLiveRun(runId: string): PhoneLiveRun {
	const { host } = useSignedIn();
	const inFront = useInFront();
	return useLiveRun(host, runId, {
		entries: ENTRIES,
		paused: !inFront,
		flushMs: 100,
		...useWhileFocused(),
	});
}
