import { now as clockNow } from "@nightshift/client";
import {
	addSection,
	type Flow,
	nodesWithin,
	onlyMoved,
	parentSection,
	type SectionProblem,
	sectionOf,
	sectionPath,
	updateSection,
} from "@nightshift/flows";
import {
	type DraftHistory,
	record,
	redo,
	startHistory,
	undo,
} from "./draft-history";
import {
	type Selection,
	type SelectionSetter,
	selectedNodeIds,
	selectedSectionIds,
	selectionIn,
} from "./selection";

const GESTURE_PAUSE_MS = 1000;

type DraftChange = Flow | ((draft: Flow) => Flow);

export type SessionState = {
	draft: Flow;
	canUndo: boolean;
	canRedo: boolean;
	revision: number;
	dirty: boolean;
	everSaved: boolean;
	selection: Selection;
	openSection: string | null;
	madeSection: string | null;
};

export type EditingSession = {
	get(): SessionState;
	settled(): SessionState;
	subscribe(listener: () => void): () => void;
	edit(change: DraftChange, gesture?: string): void;
	add(next: Flow): void;
	undo(): boolean;
	redo(): boolean;
	saved(snapshot: Flow): void;
	select: SelectionSetter;
	selectNode(nodeId: string): boolean;
	openSection(sectionId: string | null): void;
	makeSection(
		nodeIds: readonly string[],
		sectionIds?: readonly string[],
	): { ok: true; id: string } | { ok: false; problems: SectionProblem[] };
	settle(): void;
	moving(active: boolean): void;
};

type Inner = {
	history: DraftHistory;
	savedJson: string;
	revision: number;
	selection: Selection;
	openSection: string | null;
	madeSection: string | null;
	moving: boolean;
};

export function createEditingSession(
	initial: Flow,
	{ saved, now = clockNow }: { saved: boolean; now?: () => number },
): EditingSession {
	let inner: Inner = {
		history: startHistory(initial),
		savedJson: saved ? JSON.stringify(initial) : "",
		revision: 0,
		selection: null,
		openSection: null,
		madeSection: null,
		moving: false,
	};
	let state = stateOf(inner);
	let settled = state;
	const listeners = new Set<() => void>();

	const update = (change: Partial<Inner>) => {
		const next = { ...inner, ...change };
		const keys = Object.keys(next) as (keyof Inner)[];
		if (keys.every((key) => next[key] === inner[key])) return;
		const before = inner;
		inner = next;
		state = stateOf(next, before, state);
		if (!next.moving || !onlyDraftMoved(settled, state)) settled = state;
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
		update({
			history,
			revision: inner.revision + 1,
			selection: selectionIn(history.present, inner.selection),
		});
		return true;
	};

	return {
		get: () => state,
		settled: () => settled,
		subscribe: (listener) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		edit: (change, gesture) => update({ history: recorded(change, gesture) }),
		add: (next) =>
			update({
				history: recorded((current) =>
					joinOpenSection(current, next, inner.openSection),
				),
			}),
		undo: () => step(undo),
		redo: () => step(redo),
		saved: (snapshot) => update({ savedJson: JSON.stringify(snapshot) }),
		select: (change) =>
			update({
				selection:
					typeof change === "function" ? change(inner.selection) : change,
			}),
		selectNode: (nodeId) => {
			const holder = sectionOf(inner.history.present, nodeId);
			const selection: Selection = { kind: "node", id: nodeId };
			const level = holder?.id ?? null;
			if (level === inner.openSection) {
				update({ selection });
				return true;
			}
			update({ selection, openSection: level });
			return false;
		},
		openSection: (sectionId) => update({ openSection: sectionId }),
		makeSection: (nodeIds, sectionIds = []) => {
			const result = addSection(inner.history.present, nodeIds, {}, sectionIds);
			if (!result.ok) return result;
			update({
				history: recorded(result.flow),
				selection: { kind: "section", id: result.id },
				madeSection: result.id,
			});
			return { ok: true, id: result.id };
		},
		settle: () => {
			const { history, openSection, selection } = inner;
			if (pickedOutside(history.present, openSection, selection))
				update({ openSection: null });
		},
		moving: (active) => update({ moving: active }),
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
		selection: inner.selection,
		openSection: inner.openSection,
		madeSection: inner.madeSection,
	};
}

function onlyDraftMoved(before: SessionState, after: SessionState): boolean {
	const keys = Object.keys(after) as (keyof SessionState)[];
	return (
		keys.every((key) => key === "draft" || before[key] === after[key]) &&
		onlyMoved(before.draft, after.draft)
	);
}

function joinOpenSection(current: Flow, next: Flow, open: string | null): Flow {
	if (!open || !next.sections?.some((section) => section.id === open))
		return next;
	const before = new Set(current.nodes.map((node) => node.id));
	const added = next.nodes
		.map((node) => node.id)
		.filter((id) => !before.has(id) && !sectionOf(next, id));
	const had = new Set((current.sections ?? []).map((section) => section.id));
	const addedSections = (next.sections ?? [])
		.filter(
			(section) => !had.has(section.id) && !parentSection(next, section.id),
		)
		.map((section) => section.id)
		.filter((id) => id !== open);
	if (added.length === 0 && addedSections.length === 0) return next;
	return updateSection(next, open, (section) => ({
		...section,
		nodes: [...section.nodes, ...added],
		...(addedSections.length > 0 && {
			sections: [...(section.sections ?? []), ...addedSections],
		}),
	}));
}

function pickedOutside(
	flow: Flow,
	open: string | null,
	selection: Selection,
): boolean {
	const section = open === null ? undefined : sectionPath(flow, open).at(-1);
	if (!section) return false;
	const inside = (id: string) =>
		sectionPath(flow, id).some((around) => around.id === section.id);
	if (selection?.kind === "section") return !inside(selection.id);
	const members = new Set(nodesWithin(flow, section));
	return (
		selectedNodeIds(selection).some((id) => !members.has(id)) ||
		selectedSectionIds(selection).some((id) => !inside(id))
	);
}
