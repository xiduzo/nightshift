import { createFileRoute } from "@tanstack/react-router";

import { ThisComputerSettings } from "@/features/devices";
import { AgentMenus } from "@/features/flows";
import {
	preloadSettingsPage,
	SettingsPage,
	type SettingsSearch,
} from "@/features/settings";
import { HelpCostLine } from "@/features/spend";

export const Route = createFileRoute("/settings")({
	ssr: false,
	validateSearch: (search: Record<string, unknown>): SettingsSearch => {
		const out: SettingsSearch = {};
		for (const key of ["section", "agent", "item"] as const) {
			const value = search[key];
			if (typeof value === "string" && value) out[key] = value;
		}
		return out;
	},
	loader: ({ context }) => preloadSettingsPage(context.queryClient),
	component: SettingsRoute,
});

function SettingsRoute() {
	const search = Route.useSearch();
	const navigate = Route.useNavigate();
	return (
		<SettingsPage
			search={search}
			onSelect={(item) =>
				void navigate({
					search: {
						...(search.section ? { section: search.section } : {}),
						...(item ? { item } : {}),
					},
					replace: true,
				})
			}
			thisComputer={<ThisComputerSettings titled={false} />}
			agentPicker={(props) => <AgentMenus {...props} />}
			helpCost={<HelpCostLine />}
		/>
	);
}
