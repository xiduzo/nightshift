import {
	SidebarInset,
	SidebarProvider,
} from "@nightshift/ui/components/sidebar";
import { Toaster } from "@nightshift/ui/components/sonner";
import { TooltipProvider } from "@nightshift/ui/components/tooltip";
import { useRouterState } from "@tanstack/react-router";
import { ThemeProvider } from "next-themes";
import type { ReactNode } from "react";
import { isOutsideApp, useAccessGuard, VersionNotice } from "@/features/access";
import { NotificationStream } from "@/features/notifications";
import { UsageNotice } from "@/features/settings";
import { SpaceTabs } from "@/features/spaces";

import { AppLoading } from "./app-loading";
import { AppSidebar } from "./app-sidebar";
import { DesktopDownloads } from "./desktop-downloads";
import { TabBadge } from "./use-tab-badge";

export function AppShell({ children }: { children: ReactNode }) {
	const pathname = useRouterState({ select: (s) => s.location.pathname });
	const href = useRouterState({ select: (s) => s.location.href });
	const outsideApp = isOutsideApp(pathname);
	const access = useAccessGuard(pathname, href);
	const appMayShow = access === "show";
	return (
		<ThemeProvider
			attribute="class"
			defaultTheme="dark"
			enableSystem
			disableTransitionOnChange
		>
			<TooltipProvider>
				{outsideApp ? (
					children
				) : appMayShow ? (
					<SidebarProvider>
						<AppSidebar />
						<SidebarInset className="min-w-0">{children}</SidebarInset>
					</SidebarProvider>
				) : access === "loading" ? (
					<AppLoading />
				) : null}
			</TooltipProvider>
			<Toaster richColors />
			{outsideApp || !appMayShow ? null : (
				<>
					<NotificationStream />
					<DesktopDownloads />
					<SpaceTabs />
					<TabBadge />
					<UsageNotice />
					<VersionNotice />
				</>
			)}
		</ThemeProvider>
	);
}
