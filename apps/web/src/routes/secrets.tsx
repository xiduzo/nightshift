import { createFileRoute } from "@tanstack/react-router";

import { SecretsPage } from "@/features/agents";

export const Route = createFileRoute("/secrets")({
	ssr: false,
	component: SecretsPage,
});
