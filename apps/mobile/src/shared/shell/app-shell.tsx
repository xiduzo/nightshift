import { PortalHost } from "@rn-primitives/portal";
import { QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "expo-router/react-navigation";
import { StatusBar } from "expo-status-bar";
import { type ReactNode, useState } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";

import { HostProvider, VersionNotice } from "@/features/access";
import { InFrontBanner, useNotificationTaps } from "@/features/notifications";
import { createQueryClient } from "@/shared/api";
import { applyKeptAppearance, useThemeColors } from "@/shared/theme";
import { NAV_THEME } from "./nav-theme";

applyKeptAppearance();

export function AppShell({ children }: { children: ReactNode }) {
	useNotificationTaps();
	const [queryClient] = useState(createQueryClient);
	const { scheme } = useThemeColors();

	return (
		<QueryClientProvider client={queryClient}>
			<HostProvider>
				<GestureHandlerRootView style={{ flex: 1 }}>
					<KeyboardProvider>
						<ThemeProvider value={NAV_THEME[scheme]}>
							<StatusBar style={scheme === "dark" ? "light" : "dark"} />
							{children}
							<InFrontBanner />
							<VersionNotice />
							<PortalHost />
						</ThemeProvider>
					</KeyboardProvider>
				</GestureHandlerRootView>
			</HostProvider>
		</QueryClientProvider>
	);
}
