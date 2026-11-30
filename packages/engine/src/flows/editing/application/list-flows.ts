import { type FlowListItem, listFlowSources } from "@nightshift/flows";
import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import type { ProjectFlows } from "../../store";
import type { SpaceProjects } from "./ports";

export type ListFlowsPorts = {
	access: Pick<Access, "openSpace">;
	projects: SpaceProjects;
	flows: Pick<ProjectFlows, "flows">;
};

export const listFlows =
	(ports: ListFlowsPorts) =>
	async (
		actor: Actor,
		request: { spaceId: string; projectId: string },
	): Promise<FlowListItem[]> => {
		await ports.access.openSpace(actor, { spaceId: request.spaceId });
		await ports.projects.inSpace(request.projectId, request.spaceId);
		return listFlowSources(await ports.flows.flows(request.projectId));
	};
