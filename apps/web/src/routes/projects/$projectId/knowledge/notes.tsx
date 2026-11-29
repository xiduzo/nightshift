import { createFileRoute } from "@tanstack/react-router";

import { KnowledgeKeptNotesPage } from "@/features/knowledge";

export const Route = createFileRoute("/projects/$projectId/knowledge/notes")({
	component: KnowledgeKeptNotesPage,
});
