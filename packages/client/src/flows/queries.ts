import type { ApiQueryUtils } from "../api";

export function createFlowQueries(orpc: ApiQueryUtils) {
	return {
		all: () => orpc.flows.key(),
		list: (projectId: string) =>
			orpc.flows.list.queryOptions({ input: { projectId } }),
		map: (projectId: string) =>
			orpc.flows.map.queryOptions({ input: { projectId } }),
		get: (projectId: string, name: string) =>
			orpc.flows.get.queryOptions({ input: { projectId, name } }),
		notices: (projectId: string) =>
			orpc.flows.notices.queryOptions({ input: { projectId } }),
		revisions: (projectId: string, name: string) =>
			orpc.flows.revisions.queryOptions({ input: { projectId, name } }),
		revisionsKey: (projectId: string, name: string) =>
			orpc.flows.revisions.key({ input: { projectId, name } }),
		revisionKey: (projectId: string, name: string) =>
			orpc.flows.revision.key({ input: { projectId, name } }),
		revision: (
			projectId: string,
			name: string,
			revisionId: string,
			against?: string,
		) =>
			orpc.flows.revision.queryOptions({
				input: {
					projectId,
					name,
					revisionId,
					...(against !== undefined ? { against } : {}),
				},
			}),
		export: (projectId: string, name: string) => ({
			...orpc.flows.export.queryOptions({ input: { projectId, name } }),
			staleTime: 0,
			gcTime: 0,
		}),
		kept: (projectId: string, name: string) =>
			orpc.flows.kept.queryOptions({ input: { projectId, name } }),
		memory: (projectId: string, name: string) =>
			orpc.flows.memory.queryOptions({ input: { projectId, name } }),
	};
}
