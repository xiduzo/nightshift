import type { DerivedStep, RunState } from "../../log";
import { DEFAULT_RESUME_PROMPT } from "../context";

export function resumePrompt(
	run: RunState,
	step: DerivedStep,
	answer?: string,
): string {
	const started = step.sessions.at(-1)?.startSeq ?? -1;
	const named =
		step.sessions.findLast((s) => s.harnessSessionId !== null)?.startSeq ?? -1;
	const reopened = step.openings.findLast(
		(o) => o.prompt !== null && o.seq > started,
	);
	const told: { seq: number; prompt: string }[] = [];
	for (const { seq, payload } of run.resumes) {
		const { stepId, prompt, action } = payload;
		if (stepId !== step.id || action === "rerun" || prompt === null) continue;
		if (seq > (atRest(step, seq) ? named : started)) told.push({ seq, prompt });
	}
	for (const { seq, stepId, payload } of run.earlyWakes) {
		if (stepId !== step.id || payload.prompt === undefined) continue;
		if (seq > started) told.push({ seq, prompt: payload.prompt });
	}
	const prompts = new Set([
		...(reopened?.prompt ? [reopened.prompt] : []),
		...(answer ? [answer] : []),
		...told
			.filter(({ seq }) => seq > (reopened?.seq ?? -1))
			.sort((a, b) => a.seq - b.seq)
			.map(({ prompt }) => prompt),
	]);
	prompts.delete(DEFAULT_RESUME_PROMPT);
	return [...prompts].join("\n\n") || DEFAULT_RESUME_PROMPT;
}

function atRest(step: DerivedStep, seq: number): boolean {
	const session = step.sessions.findLast((s) => s.startSeq < seq);
	const outcome = session?.ending?.outcome;
	return outcome === "finished" || outcome === "failed";
}
