import type { ApiQueryUtils } from "../api";
import { readerTimeZone } from "../dashboard";

export function createProjectQueries(orpc: ApiQueryUtils) {
	return {
		all: () => orpc.projects.key(),
		list: () =>
			orpc.projects.list.queryOptions({
				input: { timeZone: readerTimeZone() },
			}),
		check: (path: string) =>
			orpc.projects.check.queryOptions({ input: { path } }),
		branches: (projectId: string) =>
			orpc.projects.branches.queryOptions({ input: { projectId } }),
		sources: () => orpc.projects.sources.queryOptions(),
		gitHubRepos: () => orpc.projects.gitHubRepos.queryOptions(),
		gitHubClone: (repo: string) => ({
			...orpc.projects.gitHubClone.queryOptions({ input: { repo } }),
			refetchInterval: (query: {
				state: { data?: { state: string } | null };
			}) => (query.state.data?.state === "cloning" ? CLONE_POLL_MS : false),
		}),
		copies: () => ({
			...orpc.projects.copies.queryOptions(),
			refetchInterval: (query: { state: { data?: { state: string }[] } }) =>
				query.state.data?.some((copy) => copy.state === "copying")
					? COPY_POLL_MS
					: COPIES_POLL_MS,
		}),
	};
}

const CLONE_POLL_MS = 1_000;
const COPY_POLL_MS = 2_000;
const COPIES_POLL_MS = 30_000;
