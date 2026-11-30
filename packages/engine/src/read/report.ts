import type { DerivedStep, RunState } from "../log";
import type { RunReportGlance } from "./views";

export const REPORT_EXCERPT_CHARS = 600;

export function reportOf(
	end: RunState["end"],
	steps: readonly DerivedStep[],
): RunReportGlance | null {
	if (end === null || end.result === null) return null;
	let found: { step: DerivedStep; seq: number } | null = null;
	for (const step of steps) {
		if (step.nodeType !== "end" || step.scope !== null) continue;
		const seq = step.openings.at(-1)?.end?.seq;
		if (seq === undefined || seq > end.seq) continue;
		if (found === null || seq > found.seq) found = { step, seq };
	}
	const text = found?.step.outputs.report;
	if (found === null || typeof text !== "string" || text === "") return null;
	return { stepId: found.step.id, ...reportExcerpt(text) };
}

export function reportExcerpt(text: string): {
	excerpt: string;
	more: boolean;
} {
	if (text.length <= REPORT_EXCERPT_CHARS)
		return { excerpt: text, more: false };
	const head = text.slice(0, REPORT_EXCERPT_CHARS + 1);
	const half = REPORT_EXCERPT_CHARS / 2;
	let end = head.lastIndexOf("\n");
	if (end < half) end = head.lastIndexOf(" ");
	if (end < half) {
		end = REPORT_EXCERPT_CHARS;
		const code = text.charCodeAt(end - 1);
		if (code >= 0xd800 && code <= 0xdbff) end -= 1;
	}
	return { excerpt: text.slice(0, end).trimEnd(), more: true };
}
