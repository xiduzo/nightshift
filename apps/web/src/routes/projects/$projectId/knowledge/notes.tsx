import { createFileRoute } from "@tanstack/react-router";

import { KnowledgeNotesPage } from "@/features/knowledge";

export const Route = createFileRoute("/projects/$projectId/knowledge/notes")({
	component: KnowledgeNotesPage,
});
