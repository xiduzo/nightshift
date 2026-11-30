import { waitingForYou } from "@nightshift/client";
import { useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";

import { useOpenGates } from "@/features/gates";
import { moonIcon, useMoonPhase } from "@/shared/moon";

const COUNT_PREFIX = /^\(\d+\+?\) /;
const ICON = "/favicon.svg";

export function useTabBadge() {
	const gates = useOpenGates();
	const open = waitingForYou(gates.data ?? []);
	const phase = useMoonPhase();
	const pathname = useRouterState({ select: (s) => s.location.pathname });

	// biome-ignore lint/correctness/useExhaustiveDependencies: a page change can reset the title.
	useEffect(() => {
		const base = document.title.replace(COUNT_PREFIX, "");
		document.title = open > 0 ? `(${open > 99 ? "99+" : open}) ${base}` : base;
		const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
		icon?.setAttribute("href", moonIcon(phase, open > 0));
	}, [open, phase, pathname]);

	useEffect(
		() => () => {
			document.title = document.title.replace(COUNT_PREFIX, "");
			document
				.querySelector<HTMLLinkElement>('link[rel="icon"]')
				?.setAttribute("href", ICON);
		},
		[],
	);
}

export function TabBadge() {
	useTabBadge();
	return null;
}
