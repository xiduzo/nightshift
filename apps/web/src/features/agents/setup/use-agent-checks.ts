import type { BuiltinCheck } from "@nightshift/flows";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { builtinQueries } from "../queries";
import {
	type CheckRow,
	type CheckSummary,
	checkRows,
	checkSummary,
} from "./check-state";

export type CheckedRow = {
	row: CheckRow;
	result: BuiltinCheck | null;
	asking: boolean;
	error: string | null;
};

export function useAgentChecks(enabled = true): {
	loading: boolean;
	rows: CheckedRow[];
	summary: CheckSummary;
	asking: boolean;
	run: () => void;
} {
	const queryClient = useQueryClient();
	const statuses = useQuery({
		...builtinQueries.agents(),
		enabled,
		meta: { quietErrors: true },
	});
	const plan = useMemo(() => checkRows(statuses.data ?? []), [statuses.data]);
	const checks = useQueries({
		queries: plan.map((row) => builtinQueries.check(row.ask)),
	});
	const rows = plan.map((row, index): CheckedRow => {
		const check = checks[index];
		return {
			row,
			result: row.blocked ?? check?.data ?? null,
			asking: !row.blocked && check?.isFetching === true,
			error: row.blocked ? null : (check?.error?.message ?? null),
		};
	});
	const run = useCallback(() => {
		void (async () => {
			const fresh = await queryClient
				.fetchQuery({ ...builtinQueries.agents(), staleTime: 0 })
				.catch(() => null);
			for (const row of checkRows(fresh ?? [])) {
				if (row.blocked) continue;
				void queryClient
					.fetchQuery({ ...builtinQueries.check(row.ask), staleTime: 0 })
					.catch(() => {});
			}
		})();
	}, [queryClient]);
	return {
		loading: enabled && statuses.isPending,
		rows,
		summary: checkSummary(rows.map((row) => row.result)),
		asking: rows.some((row) => row.asking),
		run,
	};
}
