import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import type { ProjectFlows } from "../../store";
import { flowNotFound, type RevisionKind } from "../../store";
import {
	flowRevisionView,
	type RevisionChanges,
	type RevisionView,
} from "../domain/revisions";
import type { Names, SpaceProjects } from "./ports";

export type FlowRevisionView = RevisionView<RevisionKind>;

export type ReadFlowRevisionPorts = {
	access: Pick<Access, "openSpace">;
	projects: SpaceProjects;
	flows: Pick<ProjectFlows, "flows" | "revisions">;
	names: Names;
	changes: RevisionChanges;
};

export const readFlowRevision =
	(ports: ReadFlowRevisionPorts) =>
	async (
		actor: Actor,
		request: {
			spaceId: string;
			projectId: string;
			name: string;
			revisionId: string;
			against?: string;
		},
	): Promise<FlowRevisionView> => {
		await ports.access.openSpace(actor, { spaceId: request.spaceId });
		const { projectId, name } = request;
		await ports.projects.inSpace(projectId, request.spaceId);
		return flowRevisionView(
			name,
			{
				sources: () => ports.flows.flows(projectId, { revisions: true }),
				revisions: () => ports.flows.revisions(projectId, name),
				persons: (ids) => ports.names.persons(ids),
				devices: (ids) => ports.names.devices(ids),
				notFound: () => flowNotFound(name),
			},
			ports.changes,
			{ revisionId: request.revisionId, against: request.against },
		);
	};
