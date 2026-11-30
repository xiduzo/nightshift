import { createFileRoute, redirect } from "@tanstack/react-router";

import { settingsSearchOfAgents } from "@/features/settings";

export const Route = createFileRoute("/agents")({
	validateSearch: (search: Record<string, unknown>): { item?: string } =>
		typeof search.item === "string" ? { item: search.item } : {},
	beforeLoad: ({ search }) => {
		throw redirect({
			to: "/settings",
			search: settingsSearchOfAgents(search.item),
			replace: true,
		});
	},
});
