import { now as clockNow } from "@nightshift/client";
import type { Flow } from "@nightshift/flows";
import {
	type DraftHistory,
	record,
	redo,
	startHistory,
	undo,
} from "./draft-history";

const GESTURE_PAUSE_MS = 1000;

type DraftChange = Flow | ((draft: Flow) => Flow);

export type SessionState = {
	draft: Flow;
	canUndo: boolean;
	canRedo: boolean;
	revision: number;
	dirty: boolean;
	everSaved: boolean;
	selected: string | null;
};

export type EditingSession = {
	get(): SessionState;
	subscribe(listener: () => void): () => void;
	edit(change: DraftChange, gesture?: string): void;
	add(next: Flow): void;
	undo(): boolean;
	redo(): boolean;
	saved(snapshot: Flow): void;
	select(nodeId: string | null): void;
};

type Inner = {
	history: DraftHistory;
	savedJson: string;
	revision: number;
	selected: string | null;
};

export function createEditingSession(
	initial: Flow,
	{ saved, now = clockNow }: { saved: boolean; now?: () => number },
): EditingSession {
	let inner: Inner = {
		history: startHistory(initial),
		savedJson: saved ? JSON.stringify(initial) : "",
		revision: 0,
		selected: null,
	};
	let state = stateOf(inner);
	const listeners = new Set<() => void>();

	const update = (change: Partial<Inner>) => {
		const next = { ...inner, ...change };
		const keys = Object.keys(next) as (keyof Inner)[];
		if (keys.every((key) => next[key] === inner[key])) return;
		const before = inner;
		inner = next;
		state = stateOf(next, before, state);
		for (const listener of listeners) listener();
	};

	const recorded = (change: DraftChange, gesture?: string) => {
		const merge =
			gesture === undefined
				? undefined
				: { key: gesture, at: now(), within: GESTURE_PAUSE_MS };
		const { history } = inner;
		const next =
			typeof change === "function" ? change(history.present) : change;
		return record(history, next, merge);
	};

	const step = (walk: (history: DraftHistory) => DraftHistory) => {
		const history = walk(inner.history);
		if (history === inner.history) return false;
		const { selected } = inner;
		update({
			history,
			revision: inner.revision + 1,
			selected: history.present.nodes.some((node) => node.id === selected)
				? selected
				: null,
		});
		return true;
	};

	return {
		get: () => state,
		subscribe: (listener) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		edit: (change, gesture) => update({ history: recorded(change, gesture) }),
		add: (next) => update({ history: recorded(next) }),
		undo: () => step(undo),
		redo: () => step(redo),
		saved: (snapshot) => update({ savedJson: JSON.stringify(snapshot) }),
		select: (nodeId) => update({ selected: nodeId }),
	};
}

function stateOf(
	inner: Inner,
	before?: Inner,
	previous?: SessionState,
): SessionState {
	const draft = inner.history.present;
	const same =
		before !== undefined &&
		previous !== undefined &&
		before.history.present === draft &&
		before.savedJson === inner.savedJson;
	return {
		draft,
		canUndo: inner.history.past.length > 0,
		canRedo: inner.history.future.length > 0,
		revision: inner.revision,
		dirty: same ? previous.dirty : JSON.stringify(draft) !== inner.savedJson,
		everSaved: inner.savedJson !== "",
		selected: inner.selected,
	};
}
