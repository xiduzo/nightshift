import type { NeedsItem } from "./queue";

type Handled = { key: string; version: string };

export type FocusState = {
	pinned: { key: string; kind: NeedsItem["kind"] } | null;
	skipped: readonly string[];
	handled: readonly Handled[];
};

export const FOCUS_START: FocusState = {
	pinned: null,
	skipped: [],
	handled: [],
};

export function versionOf(item: NeedsItem): string {
	return item.kind === "gate"
		? String(item.gate.openedAt)
		: String(item.run.endedAt ?? item.run.createdAt);
}

function isHandled(state: FocusState, item: NeedsItem): boolean {
	const version = versionOf(item);
	return state.handled.some(
		(done) => done.key === item.key && done.version === version,
	);
}

export function focusOrder(
	state: FocusState,
	items: readonly NeedsItem[],
): NeedsItem[] {
	const open = items.filter((item) => !isHandled(state, item));
	const skipped = new Set(state.skipped);
	const byKey = new Map(open.map((item) => [item.key, item]));
	return [
		...open.filter((item) => !skipped.has(item.key)),
		...state.skipped.flatMap((key) => {
			const item = byKey.get(key);
			return item ? [item] : [];
		}),
	];
}

export type FocusView = {
	current: NeedsItem | null;
	position: number;
	total: number;
	vanished: NeedsItem["kind"] | null;
	settled: FocusState | null;
};

export function focusView(
	state: FocusState,
	items: readonly NeedsItem[],
): FocusView {
	const order = focusOrder(state, items);
	const pinned = state.pinned
		? (order.find((item) => item.key === state.pinned?.key) ?? null)
		: null;
	const current = pinned ?? order[0] ?? null;
	const left = new Set(items.map((item) => item.key));
	const handledNow =
		state.pinned !== null &&
		state.handled.some((done) => done.key === state.pinned?.key);
	const vanished =
		state.pinned && !pinned && !handledNow ? state.pinned.kind : null;

	const skipped = state.skipped.filter((key) => left.has(key));
	const handled = state.handled.filter((done) => left.has(done.key));
	const changed =
		(current?.key ?? null) !== (state.pinned?.key ?? null) ||
		skipped.length !== state.skipped.length ||
		handled.length !== state.handled.length;

	return {
		current,
		position: current ? order.indexOf(current) + 1 : 0,
		total: order.length,
		vanished,
		settled: changed
			? {
					pinned: current ? { key: current.key, kind: current.kind } : null,
					skipped,
					handled,
				}
			: null,
	};
}

export function skip(state: FocusState, key: string): FocusState {
	return {
		...state,
		pinned: null,
		skipped: [...state.skipped.filter((each) => each !== key), key],
	};
}

export function handle(state: FocusState, item: NeedsItem): FocusState {
	return {
		pinned: null,
		skipped: state.skipped.filter((key) => key !== item.key),
		handled: [
			...state.handled.filter((done) => done.key !== item.key),
			{ key: item.key, version: versionOf(item) },
		],
	};
}

export function release(state: FocusState): FocusState {
	return { ...state, pinned: null };
}

export function reopen(state: FocusState, item: NeedsItem): FocusState {
	return {
		pinned: { key: item.key, kind: item.kind },
		skipped: state.skipped.filter((key) => key !== item.key),
		handled: state.handled.filter((done) => done.key !== item.key),
	};
}
