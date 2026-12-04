import { isRecord } from "../json";
import type { JsonValue } from "../nodes";

export type ListItem = {
	id: string;
	title: string;
	url: string | null;
	value: JsonValue;
	dependsOn: { id: string; done: boolean }[];
	done: boolean;
};

export function blockersFirst(
	items: readonly ListItem[],
): { ok: true; items: ListItem[] } | { ok: false; cycle: string[] } {
	const left = new Map<string, number>();
	for (const item of items) left.set(item.id, (left.get(item.id) ?? 0) + 1);
	const waiters = new Map<string, number[]>();
	const waits = items.map((item, index) => {
		const blockers = new Set<string>();
		for (const blocker of item.dependsOn) {
			if (blocker.id !== item.id && left.has(blocker.id)) {
				blockers.add(blocker.id);
			}
		}
		for (const id of blockers) {
			const list = waiters.get(id);
			if (list) list.push(index);
			else waiters.set(id, [index]);
		}
		return blockers.size;
	});
	const free = new LowestFirst();
	waits.forEach((count, index) => {
		if (count === 0) free.add(index);
	});
	const taken = items.map(() => false);
	const out: ListItem[] = [];
	for (let index = free.take(); index !== undefined; index = free.take()) {
		const item = items[index] as ListItem;
		taken[index] = true;
		out.push(item);
		const count = (left.get(item.id) ?? 1) - 1;
		left.set(item.id, count);
		if (count > 0) continue;
		for (const waiter of waiters.get(item.id) ?? []) {
			const rest = (waits[waiter] ?? 1) - 1;
			waits[waiter] = rest;
			if (rest === 0) free.add(waiter);
		}
	}
	if (out.length < items.length) {
		const stuck = items.filter((_, index) => !taken[index]);
		return { ok: false, cycle: findCycle(stuck) };
	}
	return { ok: true, items: out };
}

class LowestFirst {
	private readonly heap: number[] = [];

	add(value: number): void {
		const heap = this.heap;
		let at = heap.length;
		heap.push(value);
		while (at > 0) {
			const parent = (at - 1) >> 1;
			const above = heap[parent] as number;
			if (above <= value) break;
			heap[at] = above;
			at = parent;
		}
		heap[at] = value;
	}

	take(): number | undefined {
		const heap = this.heap;
		const lowest = heap[0];
		const last = heap.pop();
		if (last === undefined || heap.length === 0) return lowest;
		let at = 0;
		for (;;) {
			const left = at * 2 + 1;
			if (left >= heap.length) break;
			const right = left + 1;
			const child =
				right < heap.length && (heap[right] as number) < (heap[left] as number)
					? right
					: left;
			const below = heap[child] as number;
			if (below >= last) break;
			heap[at] = below;
			at = child;
		}
		heap[at] = last;
		return lowest;
	}
}

function findCycle(left: readonly ListItem[]): string[] {
	const byId = new Map(left.map((item) => [item.id, item]));
	const path: string[] = [];
	for (let item = left[0]; item !== undefined; ) {
		const seen = path.indexOf(item.id);
		if (seen !== -1) return path.slice(seen);
		path.push(item.id);
		const self = item.id;
		const blocker = item.dependsOn.find(
			(entry) => entry.id !== self && byId.has(entry.id),
		);
		item = blocker === undefined ? undefined : byId.get(blocker.id);
	}
	return path;
}

export type ItemState = "done" | "failed" | "blocked" | "halted" | "running";

export type NextItem =
	| { kind: "item"; item: ListItem }
	| { kind: "waiting"; items: ListItem[] }
	| { kind: "none" };

export function nextItem(
	ordered: readonly ListItem[],
	states: Readonly<Record<string, ItemState>>,
): NextItem {
	const listed = new Map(ordered.map((item) => [item.id, item]));
	const isDone = (blocker: ListItem["dependsOn"][number]) =>
		states[blocker.id] === "done" ||
		(listed.get(blocker.id)?.done ?? blocker.done);
	const doomed = new Set(
		newlyBlocked(ordered, states).map((entry) => entry.item.id),
	);

	const waiting: ListItem[] = [];
	for (const item of ordered) {
		if (item.done || Object.hasOwn(states, item.id) || doomed.has(item.id))
			continue;
		const blockers = item.dependsOn.filter((blocker) => blocker.id !== item.id);
		if (blockers.every(isDone)) return { kind: "item", item };
		waiting.push(item);
	}
	return waiting.length > 0
		? { kind: "waiting", items: waiting }
		: { kind: "none" };
}

export function waitingItems(
	ordered: readonly ListItem[],
	states: Readonly<Record<string, ItemState>>,
): { id: string; blockers: string[] }[] {
	const listed = new Map(ordered.map((entry) => [entry.id, entry]));
	return ordered
		.filter((item) => !item.done && !Object.hasOwn(states, item.id))
		.map((item) => ({
			id: item.id,
			blockers: item.dependsOn
				.filter(
					(blocker) =>
						blocker.id !== item.id &&
						states[blocker.id] !== "done" &&
						!(listed.get(blocker.id)?.done ?? blocker.done),
				)
				.map((blocker) => blocker.id),
		}));
}

export function newlyBlocked(
	ordered: readonly ListItem[],
	states: Readonly<Record<string, ItemState>>,
): { item: ListItem; blocker: string }[] {
	const stuck = new Set(
		Object.entries(states)
			.filter(([, state]) => state === "failed" || state === "blocked")
			.map(([id]) => id),
	);
	const out: { item: ListItem; blocker: string }[] = [];
	const marked = new Set<string>();
	for (let changed = true; changed; ) {
		changed = false;
		for (const item of ordered) {
			if (item.done || Object.hasOwn(states, item.id) || marked.has(item.id))
				continue;
			const blocker = item.dependsOn.find(
				(entry) => entry.id !== item.id && stuck.has(entry.id),
			);
			if (blocker === undefined) continue;
			out.push({ item, blocker: blocker.id });
			marked.add(item.id);
			stuck.add(item.id);
			changed = true;
		}
	}
	return out;
}

export function normalizeList(
	value: JsonValue,
): { ok: true; items: ListItem[] } | { ok: false; error: string } {
	if (!Array.isArray(value)) {
		return {
			ok: false,
			error: `The list is not a JSON array: ${shortText(value)}`,
		};
	}
	const items: ListItem[] = [];
	const seen = new Set<string>();
	for (const [index, element] of value.entries()) {
		const item = toItem(element, index);
		if (seen.has(item.id)) {
			return {
				ok: false,
				error: `The list has the id "${item.id}" more than once (item ${index + 1}).`,
			};
		}
		seen.add(item.id);
		items.push(item);
	}
	return { ok: true, items };
}

function key(value: JsonValue | undefined): string | null {
	if (typeof value === "string") return value === "" ? null : value;
	if (typeof value === "number" && Number.isFinite(value)) return String(value);
	return null;
}

function toItem(element: JsonValue, index: number): ListItem {
	if (!isRecord(element)) {
		return {
			id: String(index),
			title: shortText(element),
			url: null,
			value: element,
			dependsOn: [],
			done: false,
		};
	}
	const name = typeof element.name === "string" ? element.name : null;
	const title =
		typeof element.title === "string" && element.title !== ""
			? element.title
			: name !== null && name !== ""
				? name
				: shortText(element);
	return {
		id: key(element.id) ?? key(element.name) ?? String(index),
		title,
		url: typeof element.url === "string" ? element.url : null,
		value: element,
		dependsOn: dependencies(element.dependsOn ?? element.blockedBy),
		done: element.done === true,
	};
}

function dependencies(value: JsonValue | undefined): ListItem["dependsOn"] {
	if (!Array.isArray(value)) return [];
	const out: ListItem["dependsOn"] = [];
	for (const entry of value) {
		if (isRecord(entry)) {
			const id = key(entry.id);
			if (id !== null)
				out.push({
					id,
					done: typeof entry.done === "boolean" ? entry.done : true,
				});
			continue;
		}
		const id = key(entry);
		if (id !== null) out.push({ id, done: true });
	}
	return out;
}

function shortText(value: JsonValue): string {
	const text = typeof value === "string" ? value : JSON.stringify(value);
	return text.length > 60 ? `${text.slice(0, 59)}…` : text;
}
