import { Refusal } from "@nightshift/refusal";
import { PROJECT_NOT_FOUND, type SpaceProjects } from "../../keep";

export type SetClonesPorts = {
	spaceProjects: Pick<SpaceProjects, "setClones">;
};

export type SetClones = {
	spaceId: string;
	deviceId: string;
	deviceName: string;
	projectIds: readonly string[];
};

export const setClones =
	(ports: SetClonesPorts) =>
	async (
		request: SetClones,
	): Promise<{ added: string[]; removed: string[] }> => {
		const { spaceId, ...input } = request;
		const changed = await ports.spaceProjects.setClones(spaceId, input);
		if (!changed) throw new Refusal("not-found", PROJECT_NOT_FOUND);
		return changed;
	};
