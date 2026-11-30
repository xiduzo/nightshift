export type FocusInput = "pointer" | "tab";

export type FocusHistory = {
	focusedBy: FocusInput | null;
	lastInput: FocusInput | null;
};

export type AddNodeKey = {
	key: string;
	shiftKey: boolean;
	metaKey: boolean;
	ctrlKey: boolean;
	altKey: boolean;
	defaultPrevented: boolean;
	target: unknown;
};

type KeyTarget = { closest(selectors: string): unknown };

const OWNS_TAB =
	"input, textarea, select, [contenteditable='true'], [contenteditable=''], [role='dialog'], [role='alertdialog'], [role='menu'], [role='menubar'], [role='listbox'], [role='combobox']";
const CANVAS =
	".react-flow__pane, .react-flow__renderer, .react-flow__node, .react-flow__edge";

export function opensAddNode(
	event: AddNodeKey,
	history: FocusHistory,
	body: unknown,
): boolean {
	if (event.key !== "Tab" || event.defaultPrevented) return false;
	if (event.shiftKey || event.metaKey || event.ctrlKey || event.altKey)
		return false;
	const { target } = event;
	if (target === null || target === undefined || target === body)
		return history.lastInput === "pointer";
	if (!isKeyTarget(target) || target.closest(OWNS_TAB)) return false;
	return Boolean(target.closest(CANVAS)) && history.focusedBy === "pointer";
}

function isKeyTarget(target: unknown): target is KeyTarget {
	return (
		typeof target === "object" &&
		target !== null &&
		typeof (target as KeyTarget).closest === "function"
	);
}

export function trackFocusInput(target: Window): {
	history: () => FocusHistory;
	keep: () => void;
	stop: () => void;
} {
	let last: FocusInput | null = null;
	let beforeKey: FocusInput | null = null;
	let focusedBy: FocusInput | null = null;
	const onPointerDown = () => {
		last = "pointer";
	};
	const onKeyDown = (event: KeyboardEvent) => {
		beforeKey = last;
		if (event.key === "Tab") last = "tab";
	};
	const onFocusIn = () => {
		focusedBy = last;
	};
	target.addEventListener("pointerdown", onPointerDown, true);
	target.addEventListener("keydown", onKeyDown, true);
	target.addEventListener("focusin", onFocusIn, true);
	return {
		history: () => ({ focusedBy, lastInput: beforeKey }),
		keep: () => {
			last = beforeKey;
		},
		stop: () => {
			target.removeEventListener("pointerdown", onPointerDown, true);
			target.removeEventListener("keydown", onKeyDown, true);
			target.removeEventListener("focusin", onFocusIn, true);
		},
	};
}
