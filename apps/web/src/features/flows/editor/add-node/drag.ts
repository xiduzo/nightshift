import type { CatalogEntry } from "./catalog";

export const NODE_DRAG_TYPE = "application/x-nightshift-node";

export function dragEntry(
	entry: CatalogEntry,
	onDragChange: (entry: CatalogEntry | null) => void,
	onEnd?: (dropped: boolean) => void,
) {
	return {
		draggable: true,
		onDragStart: (event: React.DragEvent) => {
			event.dataTransfer.setData(NODE_DRAG_TYPE, entry.key);
			event.dataTransfer.effectAllowed = "move";
			onDragChange(entry);
		},
		onDragEnd: (event: React.DragEvent) => {
			onDragChange(null);
			onEnd?.(event.dataTransfer.dropEffect !== "none");
		},
	};
}
