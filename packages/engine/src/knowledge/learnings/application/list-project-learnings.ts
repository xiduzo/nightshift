import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import type { ProjectLearning, WaitingLearning } from "../domain/waiting";
import type { ListWaitingLearnings } from "./list-waiting-learnings";

export type ListProjectLearningsPorts = {
	access: Pick<Access, "openSpace">;
	waiting(
		actor: Actor,
		request: ListWaitingLearnings,
	): Promise<WaitingLearning[]>;
};

export type ListProjectLearnings = {
	spaceId: string;
	projectIds: readonly string[];
};

export const listProjectLearnings =
	(ports: ListProjectLearningsPorts) =>
	async (
		actor: Actor,
		{ spaceId, projectIds }: ListProjectLearnings,
	): Promise<ProjectLearning[]> => {
		await ports.access.openSpace(actor, { spaceId });
		const lists = await Promise.all(
			projectIds.map(async (projectId) =>
				(await ports.waiting(actor, { spaceId, projectId })).map(
					(learning) => ({ ...learning, projectId }),
				),
			),
		);
		return lists
			.flat()
			.sort((a, b) => b.proposedAt - a.proposedAt || a.id.localeCompare(b.id));
	};
