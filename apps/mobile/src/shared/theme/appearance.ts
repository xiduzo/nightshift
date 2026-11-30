import { Uniwind, useUniwind } from "uniwind";

import { keptStore } from "@/shared/api";
import { type Appearance, appearanceOf } from "./appearance-choice";

const KEY = "nightshift.appearance";

export function applyKeptAppearance(): void {
	let kept: string | null = null;
	try {
		kept = keptStore.getItem(KEY);
	} catch {}
	Uniwind.setTheme(appearanceOf(kept));
}

export function useAppearance(): [Appearance, (next: Appearance) => void] {
	const { theme, hasAdaptiveThemes } = useUniwind();
	const now: Appearance = hasAdaptiveThemes ? "system" : appearanceOf(theme);
	const set = (next: Appearance) => {
		Uniwind.setTheme(next);
		void keptStore.setItemAsync(KEY, next).catch(() => undefined);
	};
	return [now, set];
}
