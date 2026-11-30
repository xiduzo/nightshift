import { THEME } from "@nightshift/ui-native/lib/theme";
import {
	DarkTheme,
	DefaultTheme,
	type Theme,
} from "expo-router/react-navigation";

export const NAV_THEME: Record<"light" | "dark", Theme> = {
	light: {
		...DefaultTheme,
		colors: {
			background: THEME.light.background,
			border: THEME.light.border,
			card: THEME.light.background,
			notification: THEME.light.primary,
			primary: THEME.light.primary,
			text: THEME.light.foreground,
		},
	},
	dark: {
		...DarkTheme,
		colors: {
			background: THEME.dark.background,
			border: THEME.dark.border,
			card: THEME.dark.background,
			notification: THEME.dark.primary,
			primary: THEME.dark.primary,
			text: THEME.dark.foreground,
		},
	},
};
