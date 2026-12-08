import { createFileRoute } from "@tanstack/react-router";

import { ProjectRunsPage, preloadProjectRunsPage } from "@/features/runs";

export const Route = createFileRoute("/projects/$projectId/runs")({
	ssr: false,
	loader: ({ context, params }) =>
		preloadProjectRunsPage(context.queryClient, params.projectId),
	component: ProjectRunsRoute,
});

function ProjectRunsRoute() {
	const { projectId } = Route.useParams();
	return <ProjectRunsPage projectId={projectId} />;
}
