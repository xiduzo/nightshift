import {
	type KeptNote,
	type NoteScope,
	scopeGoneWords,
	scopeKey,
	scopeWords,
} from "@nightshift/client";
import type { ProjectFlowMap } from "@nightshift/flows";

const count = (n: number, one: string, many: string) =>
	`${n} ${n === 1 ? one : many}`;

/** The line under the heading of the page: what the notes are for, and the limit. */
export function limitLine(notesPerStep: number): string {
	return `Agents get these notes before each step: at most ${notesPerStep}, the closest first.`;
}

/** Who kept or told a note, and on which day: "Told by Ada on 2026-11-16". Empty when its file says neither. */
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

/**
 * How many steps got a note in the last 30 days. Empty for a doubted note
 * that no step got: its doubt says why.
 */
export function givenLine(note: Pick<KeptNote, "given" | "doubt">): string {
	if (note.given === 0) {
		return note.doubt === null ? "No step got it in the last 30 days" : "";
	}
	return `${count(note.given, "step", "steps")} got it in the last 30 days`;
}

/**
 * What the runs of one flow did before and since a kept note: counts, and
 * no verdict. With fewer than 3 runs on a side it says so.
 */
export function effectLine(effect: KeptNote["effects"][number]): string {
	const { flow, before, after } = effect;
	return effect.verdict === "few"
		? `${flow}: too few runs to compare. ${after.runs} since this note, ${before.runs} before.`
		: `${flow}: ${after.finished} of ${after.runs} runs finished since this note. Before: ${before.finished} of ${before.runs}.`;
}

/** The mark on a comparison when a person also changed the flow in its time, and why it matters. */
export const FLOW_CHANGED = {
	badge: "Flow changed too",
	reason:
		"You changed this flow in the same time. The difference can come from that change.",
};

/** Why to look at a kept note again: a short name for a Badge, and one sentence. */
export function doubtWords(
	note: Pick<KeptNote, "doubt" | "scope">,
	flows: ProjectFlowMap | undefined,
): { badge: string; reason: string } | null {
	switch (note.doubt) {
		case null:
			return null;
		case "stranded":
			return {
				badge: "Reaches no step",
				reason: `${scopeGoneWords(note.scope, flows) ?? "Its flow or its step no longer exists."} Move it or retire it.`,
			};
		case "left-out":
			return {
				badge: "Left out",
				reason: "Other notes took its place every time in the last 30 days.",
			};
		case "unused":
			return {
				badge: "Not used",
				reason: "No step ran where this note applies in the last 30 days.",
			};
	}
}

/** Who retired a note, on which day, and whether a newer note took its place. */
export function retiredLine(note: {
	retiredBy: string | null;
	retiredDay: string | null;
	replaced: boolean;
}): string {
	const retired = [
		"Retired",
		note.retiredBy && `by ${note.retiredBy}`,
		note.retiredDay && `on ${note.retiredDay}`,
	]
		.filter(Boolean)
		.join(" ");
	return note.replaced ? `${retired} · A newer note took its place` : retired;
}

/** The notes that apply to one place, under the words for that place. */
export type KeptGroup<T> = { key: string; title: string; notes: T[] };

/** The project first, then each flow before its steps, the flows by name. */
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

/**
 * The notes grouped by where they apply: the whole project first, then
 * each flow with its steps after it. The notes keep their order in a group.
 */
export function keptGroups<T extends { scope: NoteScope }>(
	notes: readonly T[],
	flows: ProjectFlowMap | undefined,
): KeptGroup<T>[] {
	const groups = new Map<string, KeptGroup<T> & { scope: NoteScope }>();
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
