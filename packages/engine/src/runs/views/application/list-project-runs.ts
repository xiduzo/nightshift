import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import type { ProjectRuns } from "../../../read";
import type { RunViews } from "./ports";

export type ListProjectRunsPorts = {
	views: Pick<RunViews, "projectRuns">;
	openSpace: Access["openSpace"];
};

export type ListProjectRuns = {
	spaceId: string;
	read?: { now: number; timeZone: string };
};

export const listProjectRuns =
	(ports: ListProjectRunsPorts) =>
	async (
		actor: Actor,
		request: ListProjectRuns,
	): Promise<Map<string, ProjectRuns>> => {
		await ports.openSpace(actor, { spaceId: request.spaceId });
		return ports.views.projectRuns(request.spaceId, request.read);
	};
