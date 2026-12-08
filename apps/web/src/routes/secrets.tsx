import { createFileRoute } from "@tanstack/react-router";

import { preloadSecretsPage, SecretsPage } from "@/features/agents";

export const Route = createFileRoute("/secrets")({
	ssr: false,
	loader: ({ context }) => preloadSecretsPage(context.queryClient),
	component: SecretsPage,
});
