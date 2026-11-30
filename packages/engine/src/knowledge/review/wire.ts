import type { Database } from "@nightshift/db";
import { now as timeNow } from "@nightshift/time";
import type { Access } from "../../access";
import type { KnowledgeReader } from "../files";
import type { Learnings } from "../learnings";
import type { Sources } from "../sources";
import type { KnowledgeReconciler } from "../sync";
import { drizzleKnowledgeUseLog } from "./adapters/out/drizzle-knowledge-use-log";
import { fsQuestionSetFile } from "./adapters/out/fs-question-set-file";
import { listAskedQuestions } from "./application/list-asked-questions";
import { listQuestions } from "./application/list-questions";
import { listReviewTasks } from "./application/list-review-tasks";
import { markQuestion } from "./application/mark-question";
import { readKnowledgeUse } from "./application/read-knowledge-use";
import { readQuestionSet } from "./application/read-question-set";
import type { KnowledgeUseReport } from "./domain/use";

export type ReviewDeps = {
	access: Pick<Access, "openSpace">;
	db: Database;
	folders: {
		folder(projectId: string): string;
		ensure(projectId: string): Promise<string>;
	};
	holds: Pick<KnowledgeReconciler, "startStep">;
	files: Pick<KnowledgeReader, "files">;
	sources: Pick<Sources, "sourcesIn">;
	learnings: Pick<Learnings, "ofProjects">;
	now?: () => number;
};

export type KnowledgeReview = {
	review: ReturnType<typeof listReviewTasks>;
	questions: ReturnType<typeof listQuestions>;
	markQuestion: ReturnType<typeof markQuestion>;
	use(projectId: string): Promise<KnowledgeUseReport>;
	asked: ReturnType<typeof listAskedQuestions>;
	questionSet: ReturnType<typeof readQuestionSet>;
};

export function wireReview(deps: ReviewDeps): KnowledgeReview {
	const log = drizzleKnowledgeUseLog(deps.db);
	const questions = fsQuestionSetFile(deps.folders);
	const now = deps.now ?? timeNow;
	const asked = listAskedQuestions({ log });
	const use = readKnowledgeUse({ files: deps.files, log, now });
	const questionSet = readQuestionSet({ questions, holds: deps.holds });
	return {
		review: listReviewTasks({
			sources: deps.sources,
			learnings: deps.learnings,
			asked,
			use,
		}),
		questions: listQuestions({ asked, questionSet }),
		markQuestion: markQuestion({
			access: deps.access,
			questions,
			holds: deps.holds,
			now,
		}),
		use: async (projectId) => (await use({ projectId })).use,
		asked,
		questionSet,
	};
}
