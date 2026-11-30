import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import type { NodeMemory as Remembered } from "../../../memory";
import type { NodeMemory, SpaceProjects } from "./ports";

export type ListNodeMemoryPorts = {
	access: Pick<Access, "openSpace">;
	projects: SpaceProjects;
	memory: Pick<NodeMemory, "list">;
};

export const listNodeMemory =
	(ports: ListNodeMemoryPorts) =>
	async (
		actor: Actor,
		request: {
			spaceId: string;
			projectId: string;
			flowName: string;
		},
	): Promise<Remembered[]> => {
		await ports.access.openSpace(actor, { spaceId: request.spaceId });
		const { spaceId, projectId, flowName } = request;
		await ports.projects.inSpace(projectId, spaceId);
		return ports.memory.list({ spaceId, projectId, flowName });
	};
