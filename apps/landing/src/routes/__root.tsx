import {
	createRootRoute,
	HeadContent,
	Outlet,
	Scripts,
} from "@tanstack/react-router";
import { ThemeProvider } from "next-themes";

import appCss from "../index.css?url";

const DESCRIPTION =
	"Draw once how your AI agents and you work together. Night Shift runs it on your own computers, day and night, and asks you only what needs you.";

export const Route = createRootRoute({
	head: () => ({
		meta: [
			{ charSet: "utf-8" },
			{ name: "viewport", content: "width=device-width, initial-scale=1" },
			{ title: "Night Shift: stop babysitting your agents" },
			{ name: "description", content: DESCRIPTION },
			{ property: "og:title", content: "Night Shift" },
			{ property: "og:description", content: DESCRIPTION },
			{ property: "og:type", content: "website" },
		],
		links: [
			{ rel: "stylesheet", href: appCss },
			{
				rel: "icon",
				type: "image/svg+xml",
				href: `${import.meta.env.BASE_URL}favicon.svg`,
			},
		],
	}),
	component: RootDocument,
});

function RootDocument() {
	return (
		<html lang="en" suppressHydrationWarning>
			<head>
				<HeadContent />
			</head>
			<body>
				<ThemeProvider attribute="class" defaultTheme="system" enableSystem>
					<Outlet />
				</ThemeProvider>
				<Scripts />
			</body>
		</html>
	);
}
