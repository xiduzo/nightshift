import { useSyncExternalStore } from "react";
import { useOutcomeColors } from "@/shared/theme";
import { accessoryView, createBarStore } from "./needs-bar";

export const needsBar = createBarStore();

export function useNeedsAccessory(waiting: number) {
	const bar = useSyncExternalStore(needsBar.subscribe, needsBar.get);
	const outcomeColors = useOutcomeColors();
	const view = accessoryView(bar, waiting);
	if (!view) return null;
	return {
		caption: view.caption,
		label: view.label,
		color: view.color ? outcomeColors[view.color] : undefined,
		short: view.short,
		action: view.action
			? { ...view.action, onPress: () => needsBar.send() }
			: null,
	};
}
