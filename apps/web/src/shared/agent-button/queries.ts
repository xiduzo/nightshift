import { orpc } from "@/shared/api";

export const builtinQueries = {
	agents: () => ({
		...orpc.assistant.agents.queryOptions(),
		staleTime: 5_000,
		meta: { quietErrors: true },
	}),
};
