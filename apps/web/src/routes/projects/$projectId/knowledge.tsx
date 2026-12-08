import { createFileRoute, Outlet } from "@tanstack/react-router";

import { KnowledgeLayout, preloadKnowledgePage } from "@/features/knowledge";

export const Route = createFileRoute("/projects/$projectId/knowledge")({
	ssr: false,
	loader: ({ context, params }) =>
		preloadKnowledgePage(context.queryClient, params.projectId),
	component: KnowledgeRoute,
});

function KnowledgeRoute() {
	const { projectId } = Route.useParams();
	return (
		<KnowledgeLayout projectId={projectId}>
			<Outlet />
		</KnowledgeLayout>
	);
}
