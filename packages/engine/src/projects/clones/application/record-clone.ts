import { Refusal } from "@nightshift/refusal";
import {
	type CloneRecord,
	NO_FOLDER,
	PROJECT_NOT_FOUND,
	type SpaceProjects,
} from "../../keep";

export type RecordClonePorts = {
	spaceProjects: Pick<SpaceProjects, "recordClone">;
};

export type RecordClone = { spaceId: string; clone: CloneRecord };

export const recordClone =
	(ports: RecordClonePorts) =>
	async (request: RecordClone): Promise<void> => {
		const outcome = await ports.spaceProjects.recordClone(
			request.spaceId,
			request.clone,
		);
		if (outcome === "unknown") {
			throw new Refusal("not-found", PROJECT_NOT_FOUND);
		}
		if (outcome === "without-folder") throw new Refusal("conflict", NO_FOLDER);
	};
