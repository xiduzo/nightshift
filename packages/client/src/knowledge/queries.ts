import type { ApiQueryUtils } from "../api";

const LOOK_FRESH_MS = 5 * 60_000;

export function createKnowledgeQueries(orpc: ApiQueryUtils) {
	return {
		learningsKey: () => orpc.knowledge.learnings.key(),
		getKey: () => orpc.knowledge.get.key(),
		reviewKey: () => orpc.knowledge.review.key(),
		get: (projectId: string) =>
			orpc.knowledge.get.queryOptions({ input: { projectId } }),
		review: (projectId: string) => ({
			...orpc.knowledge.review.queryOptions({ input: { projectId } }),
			meta: { quietRefetchErrors: true },
		}),
		learnings: (projectId?: string) => ({
			...orpc.knowledge.learnings.queryOptions({
				input: projectId === undefined ? {} : { projectId },
			}),
			meta: { quietRefetchErrors: true },
		}),
		keptKey: () => orpc.knowledge.keptLearnings.key(),
		retiredKey: () => orpc.knowledge.retiredLearnings.key(),
		trialKey: () => orpc.knowledge.trialLearnings.key(),
		learnedKey: () => orpc.knowledge.learned.key(),
		trial: (projectId: string) => ({
			...orpc.knowledge.trialLearnings.queryOptions({ input: { projectId } }),
			meta: { quietRefetchErrors: true },
		}),
		learned: (projectId: string, days?: number) => ({
			...orpc.knowledge.learned.queryOptions({
				input: days === undefined ? { projectId } : { projectId, days },
			}),
			meta: { quietRefetchErrors: true },
		}),
		kept: (projectId: string) => ({
			...orpc.knowledge.keptLearnings.queryOptions({ input: { projectId } }),
			meta: { quietRefetchErrors: true },
		}),
		retired: (projectId: string) =>
			orpc.knowledge.retiredLearnings.queryOptions({ input: { projectId } }),
		search: (projectId: string, query: string) =>
			orpc.knowledge.search.queryOptions({
				input: { projectId, query, limit: 20 },
			}),
		meaning: (projectId: string) =>
			orpc.knowledge.meaning.queryOptions({ input: { projectId } }),
		questions: (projectId: string) =>
			orpc.knowledge.questions.queryOptions({ input: { projectId } }),
		evaluate: (projectId: string) =>
			orpc.knowledge.evaluate.queryOptions({ input: { projectId } }),
		use: (projectId: string) =>
			orpc.knowledge.use.queryOptions({ input: { projectId } }),
		map: (projectId: string) =>
			orpc.knowledge.graph.queryOptions({ input: { projectId } }),
		look: (projectId: string, url: string) => ({
			...orpc.knowledge.look.queryOptions({
				input: { projectId, urls: [url] },
			}),
			staleTime: LOOK_FRESH_MS,
			retry: false,
		}),
		read: (projectId: string, path: string) =>
			orpc.knowledge.read.queryOptions({ input: { projectId, path } }),
		keep: () => orpc.knowledge.keepLearning.mutationOptions(),
		delete: () => orpc.knowledge.deleteLearning.mutationOptions(),
		settleNote: () => orpc.knowledge.settleNote.mutationOptions(),
		tell: () => orpc.knowledge.tell.mutationOptions(),
	};
}
