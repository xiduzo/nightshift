import {
	type ApiOutputs,
	type KeptNote,
	type NoteScope,
	scopeGoneWords,
	scopeKey,
	scopeWords,
} from "@nightshift/client";
import type { ProjectFlowMap } from "@nightshift/flows";

export type TrialNote = ApiOutputs["knowledge"]["trialLearnings"][number];

const count = (n: number, one: string, many: string) =>
	`${n} ${n === 1 ? one : many}`;

export function limitLine(notesPerStep: number): string {
	return `Agents get these notes before each step: at most ${notesPerStep}. The notes for the step come first, then the notes that helped.`;
}

export function keptByLine(note: {
	by: string | null;
	how: "told" | "kept" | null;
	day: string | null;
}): string {
	const how = note.how === "told" ? "Told" : "Kept";
	if (note.by === null && note.day === null) return "";
	return [how, note.by && `by ${note.by}`, note.day && `on ${note.day}`]
		.filter(Boolean)
		.join(" ");
}

export function givenLine(note: {
	given: number;
	doubt: KeptNote["doubt"];
}): string {
	if (note.given === 0) {
		return note.doubt === null ? "No step got it in the last 30 days" : "";
	}
	return `${count(note.given, "step", "steps")} got it in the last 30 days`;
}

const times = (n: number) => count(n, "time", "times");

export function recordLine(note: {
	helped: number;
	wrong: number;
	seenAgain: number;
}): string {
	return [
		note.helped > 0 ? `Helped ${times(note.helped)}` : null,
		note.wrong > 0 ? `Reported wrong ${times(note.wrong)}` : null,
		note.seenAgain > 0 ? `Learned again ${times(note.seenAgain)}` : null,
	]
		.filter((part) => part !== null)
		.join(" · ");
}

export function progressLine(progress: TrialNote["progress"]): string {
	return `${progress.runs} of ${count(progress.runsNeeded, "run", "runs")} · ${progress.days} of ${count(progress.daysNeeded, "day", "days")}`;
}

type Change = NonNullable<KeptNote["lastChange"]>;

const RETIRE_REASONS: Partial<Record<NonNullable<Change["reason"]>, string>> = {
	"wrong-reports": "Steps reported it wrong.",
	"runs-worse": "Runs were worse with it.",
	"not-helped": "No step said that it helped.",
	replaced: "A newer note took its place.",
	stranded: "Its flow or its step is gone.",
	unused: "No step ran where it applies for 30 days.",
	"left-out": "No step got it for 30 days.",
	"same-note": "Another note says the same.",
};

export function retireReason(reason: Change["reason"]): string | null {
	return reason === null ? null : (RETIRE_REASONS[reason] ?? null);
}

export function keptChangeLine(change: KeptNote["lastChange"]): string | null {
	if (change === null) return null;
	if (change.change === "waits") {
		return "Steps reported it wrong. Night Shift asks you about it on the Knowledge page.";
	}
	if (change.change === "restored") {
		return "Night Shift restored it. A rule retired it too early.";
	}
	if (change.change !== "kept") return null;
	if (change.reason === "helped") {
		return "Night Shift kept it after its trial. Steps said that it helped.";
	}
	return change.reason === "few-runs"
		? "Night Shift kept it after its trial. Too few runs to compare."
		: "Night Shift kept it after its trial. Runs were not worse with it.";
}

export function effectLine(effect: KeptNote["effects"][number]): string {
	const { flow, before, after } = effect;
	return effect.verdict === "few"
		? `${flow}: too few runs to compare. ${after.runs} since this note, ${before.runs} before.`
		: `${flow}: ${after.finished} of ${after.runs} runs finished since this note. Before: ${before.finished} of ${before.runs}.`;
}

export const FLOW_CHANGED = {
	badge: "Flow changed too",
	reason:
		"You changed this flow in the same time. The difference can come from that change.",
};

export function doubtLine(
	note: Pick<KeptNote, "doubt" | "scope" | "origin">,
	flows: ProjectFlowMap | undefined,
	mode: "off" | "ask" | "auto",
): string | null {
	if (note.origin === "learned" && mode === "auto") return null;
	switch (note.doubt) {
		case null:
			return null;
		case "stranded":
			return `${scopeGoneWords(note.scope, flows) ?? "Its flow or its step no longer exists."} Move it or retire it.`;
		case "left-out":
			return "Other notes took its place every time in the last 30 days.";
		case "unused":
			return "No step ran where this note applies in the last 30 days.";
	}
}

export function retiredLine(note: {
	retiredBy: string | null;
	retiredDay: string | null;
	replaced: boolean;
	reason: string | null;
}): string {
	const retired = [
		"Retired",
		note.retiredBy && `by ${note.retiredBy}`,
		note.retiredDay && `on ${note.retiredDay}`,
	]
		.filter(Boolean)
		.join(" ");
	const why = note.replaced ? "A newer note took its place." : note.reason;
	return why ? `${retired} · ${why}` : retired;
}

export type NoteGroup<T> = { key: string; title: string; notes: T[] };

function placeOrder(scope: NoteScope): [number, string, number, string] {
	switch (scope.kind) {
		case "project":
			return [0, "", 0, ""];
		case "flow":
			return [1, scope.flow, 0, ""];
		case "node":
			return [1, scope.flow, 1, scope.node];
	}
}

export function noteGroups<T extends { scope: NoteScope }>(
	notes: readonly T[],
	flows: ProjectFlowMap | undefined,
): NoteGroup<T>[] {
	const groups = new Map<string, NoteGroup<T> & { scope: NoteScope }>();
	for (const note of notes) {
		const key = scopeKey(note.scope);
		const group = groups.get(key) ?? {
			key,
			title: scopeWords(note.scope, flows),
			scope: note.scope,
			notes: [],
		};
		group.notes.push(note);
		groups.set(key, group);
	}
	return [...groups.values()]
		.sort((a, b) => {
			const [kindA, flowA, stepA, nodeA] = placeOrder(a.scope);
			const [kindB, flowB, stepB, nodeB] = placeOrder(b.scope);
			return (
				kindA - kindB ||
				flowA.localeCompare(flowB) ||
				stepA - stepB ||
				nodeA.localeCompare(nodeB)
			);
		})
		.map(({ key, title, notes }) => ({ key, title, notes }));
}
