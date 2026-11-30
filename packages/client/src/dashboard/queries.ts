import type { ApiQueryUtils } from "../api";
import { localZone } from "../time";
import type { DashboardInput, NightRange } from "./types";

const POLL_MS = 5 * 60_000;

export function readerTimeZone(): string {
	return localZone();
}

export function createDashboardQueries(orpc: ApiQueryUtils) {
	return {
		summary: (input: DashboardInput = {}) => ({
			...orpc.dashboard.summary.queryOptions({
				input: { ...input, timeZone: readerTimeZone() },
			}),
			refetchInterval: POLL_MS,
			meta: { quietRefetchErrors: true },
		}),
		changes: (projectId: string, flowName: string, nights: NightRange) => ({
			...orpc.dashboard.changes.queryOptions({
				input: {
					projectId,
					flowName,
					nights,
					timeZone: readerTimeZone(),
				},
			}),
			refetchInterval: POLL_MS,
			meta: { quietRefetchErrors: true },
		}),
		spend: () => ({
			...orpc.dashboard.spend.queryOptions({
				input: { timeZone: readerTimeZone() },
			}),
			refetchInterval: POLL_MS,
			meta: { quietRefetchErrors: true },
		}),
	};
}
