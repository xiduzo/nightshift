import type { ProjectLearning, WaitingLearning } from "../domain/waiting";
import type { ListWaitingLearnings } from "./list-waiting-learnings";

export type ListProjectLearningsPorts = {
	waiting(request: ListWaitingLearnings): Promise<WaitingLearning[]>;
};

export type ListProjectLearnings = { projectIds: readonly string[] };

export const listProjectLearnings =
	(ports: ListProjectLearningsPorts) =>
	async ({ projectIds }: ListProjectLearnings): Promise<ProjectLearning[]> => {
		const lists = await Promise.all(
			projectIds.map(async (projectId) =>
				(await ports.waiting({ projectId })).map((learning) => ({
					...learning,
					projectId,
				})),
			),
		);
		return lists
			.flat()
			.sort((a, b) => b.proposedAt - a.proposedAt || a.id.localeCompare(b.id));
	};
