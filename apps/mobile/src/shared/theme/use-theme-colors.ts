import { THEME, type ThemeName } from "@nightshift/ui-native/lib/theme";
import { useUniwind } from "uniwind";

export function useThemeColors(): {
	scheme: ThemeName;
	colors: (typeof THEME)[ThemeName];
} {
	const { theme } = useUniwind();
	const scheme: ThemeName = theme === "dark" ? "dark" : "light";
	return { scheme, colors: THEME[scheme] };
}
