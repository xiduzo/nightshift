import { useState } from "react";
import type { PaletteItem } from "../../node-kinds";
import { isPaletteItem } from "./catalog";

export const RECENT_MAX = 8;

export const RECENT_START: readonly PaletteItem[] = [
	"agent",
	"command",
	"gate",
	"branch",
	"value",
];

const STORAGE_KEY = "nightshift:recent-nodes";

export function withRecent(
	list: readonly PaletteItem[],
	item: PaletteItem,
): PaletteItem[] {
	return [item, ...list.filter((other) => other !== item)].slice(0, RECENT_MAX);
}

export function readRecent(raw: string | null): PaletteItem[] {
	try {
		const parsed: unknown = raw ? JSON.parse(raw) : null;
		if (!Array.isArray(parsed)) return [...RECENT_START];
		const items = [...new Set(parsed.filter(isPaletteItem))];
		return items.length > 0 ? items.slice(0, RECENT_MAX) : [...RECENT_START];
	} catch {
		return [...RECENT_START];
	}
}

export function useRecentNodes() {
	const [items, setItems] = useState<PaletteItem[]>(() => {
		try {
			return readRecent(localStorage.getItem(STORAGE_KEY));
		} catch {
			return [...RECENT_START];
		}
	});
	const remember = (item: PaletteItem) => {
		setItems((list) => {
			const next = withRecent(list, item);
			try {
				localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
			} catch {}
			return next;
		});
	};
	return { items, remember };
}
