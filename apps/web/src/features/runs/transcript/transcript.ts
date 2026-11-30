import type { TranscriptEntry } from "@/shared/api";
import { applyStepEntries } from "./step-entries";
import { emptyTranscript, type RunTranscript } from "./transcript-state";

export function applyEntries(
	state: RunTranscript,
	entries: TranscriptEntry[],
): RunTranscript {
	const fresh = entries.filter((entry) => entry.seq > state.lastSeq);
	if (fresh.length === 0) return state;
	fresh.sort((a, b) => a.seq - b.seq);

	const byStep = new Map<string, TranscriptEntry[]>();
	for (const entry of fresh) {
		const list = byStep.get(entry.stepId);
		if (list) list.push(entry);
		else byStep.set(entry.stepId, [entry]);
	}

	let lastWait = state.lastWait;
	for (const entry of fresh) {
		const event = entry.event;
		if (event.type === "wait") {
			lastWait = {
				stepId: entry.stepId,
				reason: event.reason,
				until: event.until,
				message: event.message,
				...(event.signal !== undefined ? { signal: event.signal } : {}),
				at: entry.at,
			};
		} else if (event.type === "wake") {
			lastWait = null;
		}
	}

	const steps = new Map(state.steps);
	for (const [stepId, stepEntries] of byStep) {
		steps.set(
			stepId,
			applyStepEntries(steps.get(stepId) ?? emptyTranscript, stepEntries),
		);
	}

	return {
		steps,
		lastSeq: fresh[fresh.length - 1]?.seq ?? state.lastSeq,
		lastWait,
	};
}
