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
	added: number;
	removed: number;
	omitted: number;
	overlapped: boolean;
};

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
		const files = changedFiles([], undefined, event);
		groups.push({
			stepId,
			files,
			added: files.reduce((sum, file) => sum + (file.lines?.added ?? 0), 0),
			removed: files.reduce((sum, file) => sum + (file.lines?.removed ?? 0), 0),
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
