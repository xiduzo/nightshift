export type EditKey = "undo" | "redo" | "copy" | "cut" | "paste";

export type EditKeys = Record<EditKey, () => boolean>;

export function editKeyOf(
	event: Pick<
		KeyboardEvent,
		"key" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey"
	>,
): EditKey | null {
	if (!(event.metaKey || event.ctrlKey) || event.altKey) return null;
	const key = event.key.toLowerCase();
	if (key === "z") return event.shiftKey ? "redo" : "undo";
	if (event.shiftKey) return null;
	if (key === "y") return "redo";
	if (key === "c") return "copy";
	if (key === "x") return "cut";
	if (key === "v") return "paste";
	return null;
}

export function leavesKeyToPage(event: KeyboardEvent, edit: EditKey): boolean {
	const target = event.target instanceof Element ? event.target : null;
	if (
		target?.closest(
			"input, textarea, select, [contenteditable='true'], [role='dialog'], [role='alertdialog']",
		)
	)
		return true;
	if (edit !== "copy" && edit !== "cut") return false;
	const selected = window.getSelection();
	return selected !== null && !selected.isCollapsed;
}
