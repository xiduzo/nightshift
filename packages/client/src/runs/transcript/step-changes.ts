import type { TranscriptEntry, WorktreeChangesEvent } from "../types";
import { type ChangedFile, changedFiles } from "./changed-files";

export type StepChanges = ReadonlyMap<string, WorktreeChangesEvent>;

export function lastWorktreeChanges(
	entries: readonly Pick<TranscriptEntry, "event">[],
): WorktreeChangesEvent | undefined {
	for (let i = entries.length - 1; i >= 0; i--) {
		const event = entries[i]?.event;
		if (event?.type === "worktree-changes") return event;
	}
	return undefined;
}

export function applyStepChanges(
	kept: StepChanges,
	entries: readonly Pick<TranscriptEntry, "stepId" | "event">[],
): StepChanges {
	let next: Map<string, WorktreeChangesEvent> | null = null;
	for (const { stepId, event } of entries) {
		if (event.type !== "worktree-changes") continue;
		next ??= new Map(kept);
		next.set(stepId, event);
	}
	return next ?? kept;
}

export type StepChangedFiles = {
	stepId: string;
	files: ChangedFile[];
	omitted: number;
	overlapped: boolean;
};

export type ChangeTotals = { files: number; added: number; removed: number };

export function stepChangeTotals(
	changes: StepChanges,
	stepIds: readonly string[],
): ChangeTotals {
	const paths = new Set<string>();
	let omitted = 0;
	let added = 0;
	let removed = 0;
	for (const stepId of stepIds) {
		const event = changes.get(stepId);
		if (!event) continue;
		omitted += event.omitted ?? 0;
		for (const file of event.files) {
			paths.add(file.path);
			added += file.added;
			removed += file.removed;
		}
	}
	return { files: paths.size + omitted, added, removed };
}

export function stepChangedFiles(
	changes: StepChanges,
	stepIds: readonly string[],
): StepChangedFiles[] {
	const groups: StepChangedFiles[] = [];
	for (const stepId of stepIds) {
		const event = changes.get(stepId);
		if (!event) continue;
		const omitted = event.omitted ?? 0;
		if (event.files.length === 0 && omitted === 0) continue;
		groups.push({
			stepId,
			files: changedFiles([], undefined, event),
			omitted,
			overlapped: event.overlapped === true,
		});
	}
	return groups;
}

export function linesLabel(
	lines: { added: number; removed: number } | undefined,
): string | null {
	if (!lines) return null;
	return `+${lines.added} −${lines.removed}`;
}
