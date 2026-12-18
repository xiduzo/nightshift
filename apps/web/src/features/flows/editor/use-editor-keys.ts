import { useEffect, useRef } from "react";
import { type EditKeys, editKeyOf, leavesKeyToPage } from "./edit-keys";

export function useEditorKeys({ save }: { save: () => void }) {
	const editKeysRef = useRef<EditKeys | null>(null);

	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			const mod = event.metaKey || event.ctrlKey;
			const key = event.key.toLowerCase();
			if (key === "s" && mod) {
				event.preventDefault();
				save();
			}
			const edit = editKeyOf(event);
			const edits = editKeysRef.current;
			if (edit && edits && !leavesKeyToPage(event)) {
				if (edits[edit]()) event.preventDefault();
				return;
			}
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [save]);
	return { editKeysRef };
}

export function useEscapeCloses({
	inspectorOpen,
	starting,
	closeInspector,
}: {
	inspectorOpen: boolean;
	starting: boolean;
	closeInspector: () => void;
}) {
	useEffect(() => {
		if (!inspectorOpen || starting) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || event.defaultPrevented) return;
			const target = event.target as HTMLElement | null;
			if (
				target?.closest(
					"input, textarea, select, [contenteditable='true'], [role='dialog'], [role='alertdialog'], [role='menu'], [role='listbox'], [data-slot$='-content']",
				)
			)
				return;
			closeInspector();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [inspectorOpen, starting, closeInspector]);
}
