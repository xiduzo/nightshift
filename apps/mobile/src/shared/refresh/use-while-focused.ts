import { useIsFocused } from "expo-router";

export function useWhileFocused(): { subscribed: boolean } {
	return { subscribed: useIsFocused() };
}
