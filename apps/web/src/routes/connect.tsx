import { createFileRoute } from "@tanstack/react-router";

import { ConnectPage } from "@/features/access";

export const Route = createFileRoute("/connect")({
	ssr: false,
	validateSearch: (search: Record<string, unknown>) => ({
		client_id:
			typeof search.client_id === "string" ? search.client_id : undefined,
	}),
	component: ConnectRoute,
});

function ConnectRoute() {
	const { client_id: clientId } = Route.useSearch();
	return <ConnectPage clientId={clientId} />;
}
