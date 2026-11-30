import { useSyncExternalStore } from "react";

import { keptStore } from "@/shared/api";

const KEY = "nightshift.left-runs";

const KEEP = 100;

let left: readonly string[] = read();
const listeners = new Set<() => void>();

function read(): string[] {
	try {
		const value = JSON.parse(keptStore.getItem(KEY) ?? "[]");
		return Array.isArray(value)
			? value.filter((id): id is string => typeof id === "string")
			: [];
	} catch {
		return [];
	}
}

function write(next: readonly string[]): void {
	left = next;
	for (const listener of listeners) listener();
	void keptStore.setItemAsync(KEY, JSON.stringify(next)).catch(() => {});
}

export function leaveRun(runId: string): void {
	if (left.includes(runId)) return;
	write([runId, ...left].slice(0, KEEP));
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

function snapshot(): readonly string[] {
	return left;
}

export function useLeftRuns(): readonly string[] {
	return useSyncExternalStore(subscribe, snapshot);
}
