import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import type { KeptValue } from "../../../variables";
import type { KeptValues, SpaceProjects } from "./ports";

export type ListKeptValuesPorts = {
	access: Pick<Access, "openSpace">;
	projects: SpaceProjects;
	kept: Pick<KeptValues, "list">;
};

export const listKeptValues =
	(ports: ListKeptValuesPorts) =>
	async (
		actor: Actor,
		request: {
			spaceId: string;
			projectId: string;
			flowName: string;
		},
	): Promise<KeptValue[]> => {
		await ports.access.openSpace(actor, { spaceId: request.spaceId });
		const { spaceId, projectId, flowName } = request;
		await ports.projects.inSpace(projectId, spaceId);
		return ports.kept.list({ spaceId, projectId, flowName });
	};
