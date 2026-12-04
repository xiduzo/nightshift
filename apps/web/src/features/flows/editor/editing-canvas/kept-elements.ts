import { useMemo, useRef } from "react";

const DEPTH = 4;

function sameUpTo(a: unknown, b: unknown, depth: number): boolean {
	if (a === b) return true;
	if (depth === 0 || !isRecord(a) || !isRecord(b)) return false;
	if (Array.isArray(a) !== Array.isArray(b)) return false;
	const keys = Object.keys(a);
	if (keys.length !== Object.keys(b).length) return false;
	return keys.every(
		(key) => Object.hasOwn(b, key) && sameUpTo(a[key], b[key], depth - 1),
	);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

export function keptElements<T extends { id: string }>(
	before: readonly T[],
	next: readonly T[],
): readonly T[] {
	const byId = new Map(before.map((element) => [element.id, element]));
	let changed = before.length !== next.length;
	const kept = next.map((element, index) => {
		const old = byId.get(element.id);
		const same = old !== undefined && sameUpTo(old, element, DEPTH);
		if (!same || before[index] !== old) changed = true;
		return same ? old : element;
	});
	return changed ? kept : before;
}

export function useKeptElements<T extends { id: string }>(
	elements: readonly T[],
): T[] {
	const last = useRef<readonly T[]>([]);
	return useMemo(() => {
		last.current = keptElements(last.current, elements);
		return last.current as T[];
	}, [elements]);
}
