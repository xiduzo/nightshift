export type EditKey = "undo" | "redo";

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
	return null;
}

export function leavesKeyToPage(event: KeyboardEvent): boolean {
	const target = event.target instanceof Element ? event.target : null;
	return (
		target?.closest(
			"input, textarea, select, [contenteditable='true'], [role='dialog'], [role='alertdialog']",
		) != null
	);
}
