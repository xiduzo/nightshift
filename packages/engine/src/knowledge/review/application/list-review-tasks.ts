import type { KnowledgeFile } from "../../files";
import type { Learnings, ProjectLearning } from "../../learnings";
import { learningNode, questionNode } from "../../map";
import type { KnowledgeSync, Sources, SourcesSpace } from "../../sources";
import { type ReviewTaskOf, reviewTasks } from "../domain/review-tasks";
import type { listAskedQuestions } from "./list-asked-questions";
import type { readKnowledgeUse } from "./read-knowledge-use";

export type ListReviewTasksPorts = {
	sources: Pick<Sources, "sourcesIn">;
	learnings: Pick<Learnings, "ofProjects">;
	asked: ReturnType<typeof listAskedQuestions>;
	use: ReturnType<typeof readKnowledgeUse>;
};

export type ListReviewTasks = { projectId: string; space: SourcesSpace };

export type ReviewTask = ReviewTaskOf<
	KnowledgeSync,
	ProjectLearning,
	KnowledgeFile
>;

export const listReviewTasks =
	(ports: ListReviewTasksPorts) =>
	async ({ projectId, space }: ListReviewTasks): Promise<ReviewTask[]> => {
		const [syncs, waiting, asked, used] = await Promise.all([
			ports.sources.sourcesIn(space).syncs(projectId),
			ports.learnings.ofProjects({ projectIds: [projectId] }),
			ports.asked({ projectId }),
			ports.use({ projectId }),
		]);
		const unused = new Set(used.use.unused);
		return reviewTasks(
			{
				syncs,
				learnings: waiting,
				asked,
				unused: used.files.filter((file) => unused.has(file.path)),
			},
			{ learning: learningNode, question: questionNode },
		);
	};
