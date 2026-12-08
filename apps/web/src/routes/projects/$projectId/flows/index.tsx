import { createFileRoute } from "@tanstack/react-router";

import { ProjectFlowsPage, preloadFlowsPage } from "@/features/flows";

export const Route = createFileRoute("/projects/$projectId/flows/")({
	ssr: false,
	loader: ({ context, params }) =>
		preloadFlowsPage(context.queryClient, params.projectId),
	component: ProjectFlowsRoute,
});

function ProjectFlowsRoute() {
	const { projectId } = Route.useParams();
	return <ProjectFlowsPage projectId={projectId} />;
}
