import type { FlowSources } from "@nightshift/flows";
import type { FlowRead } from "../domain/flow-json";
import type { FlowStore, ProjectSpaces } from "./ports";

export type ReadProjectFlowsPorts = {
	store: Pick<FlowStore, "read">;
	projects: ProjectSpaces;
};

export const readProjectFlows =
	(ports: ReadProjectFlowsPorts) =>
	async (request: { projectId: string } & FlowRead): Promise<FlowSources> => {
		await ports.projects.spaceOf(request.projectId);
		return ports.store.read(
			request.projectId,
			request.revisions ? { revisions: true } : {},
		);
	};
