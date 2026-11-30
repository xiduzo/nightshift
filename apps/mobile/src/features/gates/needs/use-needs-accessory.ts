import { useSyncExternalStore } from "react";
import { useThemeColors } from "@/shared/theme";
import { OUTCOME_HEX } from "@/shared/tone";
import { accessoryView, createBarStore } from "./needs-bar";

export const needsBar = createBarStore();

export function useNeedsAccessory(waiting: number) {
	const bar = useSyncExternalStore(needsBar.subscribe, needsBar.get);
	const { scheme } = useThemeColors();
	const view = accessoryView(bar, waiting);
	if (!view) return null;
	return {
		caption: view.caption,
		label: view.label,
		color: view.color ? OUTCOME_HEX[scheme][view.color] : undefined,
		short: view.short,
		action: view.action
			? { ...view.action, onPress: () => needsBar.send() }
			: null,
	};
}
