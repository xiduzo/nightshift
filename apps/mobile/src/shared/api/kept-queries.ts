export const KEPT_PATHS = [
	"dashboard.summary",
	"gates.list",
	"runs.list",
	"projects.list",
	"flows.list",
	"schedules.list",
	"spaces.list",
] as const;

const KEPT = new Set<string>(KEPT_PATHS);

export const KEPT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

type QueryLike = {
	queryKey: readonly unknown[];
	state: { status: string };
};

function typeOf(queryKey: readonly unknown[]): unknown {
	return (queryKey[1] as { type?: unknown } | undefined)?.type;
}

export function keptQuery(query: QueryLike): boolean {
	if (query.state.status !== "success") return false;
	const [path] = query.queryKey;
	if (!Array.isArray(path)) return false;
	const type = typeOf(query.queryKey);
	return (type === "query" || type === "infinite") && KEPT.has(path.join("."));
}

type KeptQuery = { queryKey: readonly unknown[]; state: { data?: unknown } };

export function firstPageOnly<
	T extends { clientState: { queries: readonly KeptQuery[] } },
>(kept: T): T {
	return {
		...kept,
		clientState: {
			...kept.clientState,
			queries: kept.clientState.queries.map((query) => {
				if (typeOf(query.queryKey) !== "infinite") return query;
				const data = query.state.data as
					| { pages: unknown[]; pageParams: unknown[] }
					| undefined;
				if (!data || data.pages.length <= 1) return query;
				return {
					...query,
					state: {
						...query.state,
						data: {
							pages: data.pages.slice(0, 1),
							pageParams: data.pageParams.slice(0, 1),
						},
					},
				};
			}),
		},
	};
}
