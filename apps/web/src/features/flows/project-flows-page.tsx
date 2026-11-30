import { ProjectPage } from "@/features/projects";

import { FlowList } from "./flow-list";

export function ProjectFlowsPage({ projectId }: { projectId: string }) {
	return (
		<ProjectPage projectId={projectId} section="Flows">
			{(project) => <FlowList projectId={project.id} />}
		</ProjectPage>
	);
}
