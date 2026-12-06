import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import type { ProjectFlows } from "../../store";
import { flowNotFound, type RevisionKind } from "../../store";
import {
	flowHistory,
	type RevisionChanges,
	type RevisionItem,
} from "../domain/revisions";
import type { Names, SpaceProjects } from "./ports";

export type FlowRevisionItem = RevisionItem<RevisionKind>;

export type ListFlowRevisionsPorts = {
	access: Pick<Access, "openSpace">;
	projects: SpaceProjects;
	flows: Pick<ProjectFlows, "flows" | "revisions">;
	names: Names;
	changes: RevisionChanges;
};

export const listFlowRevisions =
	(ports: ListFlowRevisionsPorts) =>
	async (
		actor: Actor,
		request: {
			spaceId: string;
			projectId: string;
			name: string;
		},
	): Promise<FlowRevisionItem[]> => {
		await ports.access.openSpace(actor, { spaceId: request.spaceId });
		const { projectId, name } = request;
		await ports.projects.inSpace(projectId, request.spaceId);
		const items = await flowHistory(
			name,
			{
				sources: () => ports.flows.flows(projectId, { revisions: true }),
				revisions: () => ports.flows.revisions(projectId, name),
				persons: (ids) => ports.names.persons(ids),
				devices: (ids) => ports.names.devices(ids),
				notFound: () => flowNotFound(name),
			},
			ports.changes,
		);
		return items.reverse();
	};
