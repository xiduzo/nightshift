import type { Flow } from "@nightshift/flows";

export type UndoTarget = {
	readFlow: () => Flow;
	changeFlow: (change: (flow: Flow) => Flow) => void;
};

export function canUndo(current: Flow, after: Flow): boolean {
	return current === after || JSON.stringify(current) === JSON.stringify(after);
}

export function undoDraft(
	target: UndoTarget,
	{ before, after }: { before: Flow; after: Flow },
): boolean {
	if (!canUndo(target.readFlow(), after)) return false;
	target.changeFlow(() => before);
	return true;
}
