import { createFileRoute } from "@tanstack/react-router";

import { KnowledgeSettingsPage } from "@/features/knowledge";

export const Route = createFileRoute("/projects/$projectId/knowledge/settings")(
	{
		component: KnowledgeSettingsPage,
	},
);
