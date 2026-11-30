import { createFileRoute } from "@tanstack/react-router";

import { SpaceSecretsPage } from "@/features/agents";

export const Route = createFileRoute("/space-secrets")({
	ssr: false,
	component: SpaceSecretsPage,
});
