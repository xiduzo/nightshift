import { Refusal } from "@nightshift/refusal";
import {
	type ListedProject,
	PROJECT_NOT_FOUND,
	type ProjectStore,
} from "../../keep";

export type FindProjectPorts = {
	store: Pick<ProjectStore, "find">;
};

export type FindProject = { projectId: string; spaceId?: string };

export const findProject =
	(ports: FindProjectPorts) =>
	async (request: FindProject): Promise<ListedProject> => {
		const found = await ports.store.find(request.projectId, request.spaceId);
		if (!found) throw new Refusal("not-found", PROJECT_NOT_FOUND);
		return found;
	};
