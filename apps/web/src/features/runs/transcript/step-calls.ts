import { touchesFiles } from "@nightshift/client";
import type { ToolItem, TranscriptItem } from "./transcript-items";

export type StepCalls = {
	calls: readonly ToolItem[];
	edits: readonly ToolItem[];
};

const touching = new WeakMap<ToolItem, boolean>();

function edits(call: ToolItem): boolean {
	let known = touching.get(call);
	if (known === undefined) {
		known = touchesFiles(call);
		touching.set(call, known);
	}
	return known;
}

function kept<T>(next: readonly T[], old: readonly T[]): readonly T[] {
	return next.length === old.length && next.every((one, at) => one === old[at])
		? old
		: next;
}

export function stepCalls(
	items: readonly TranscriptItem[],
	old: StepCalls,
): StepCalls {
	const calls = kept(
		items.flatMap((item) =>
			item.kind === "tool"
				? [
						item,
						...(item.steps ?? []).filter(
							(inner): inner is ToolItem => inner.kind === "tool",
						),
					]
				: [],
		),
		old.calls,
	);
	if (calls === old.calls) return old;
	return { calls, edits: kept(calls.filter(edits), old.edits) };
}
