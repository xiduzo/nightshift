import type { ApiQueryUtils } from "../api";
import { localZone } from "../time";
import type { DashboardInput, DayRange, ProfileEnergyInput } from "./types";

const POLL_MS = 5 * 60_000;
const LIVE_ENERGY_STALE_MS = 15_000;
const ENDED_ENERGY_STALE_MS = 60_000;
const FORECAST_POLL_MS = 60_000;
const PROFILE_ENERGY_STALE_MS = 5 * 60_000;
const ROUTES_STALE_MS = 60_000;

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
		changes: (projectId: string, flowName: string, range: DayRange) => ({
			...orpc.dashboard.changes.queryOptions({
				input: {
					projectId,
					flowName,
					range,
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
		runEnergy: (runId: string, live: boolean) => ({
			...orpc.dashboard.runEnergy.queryOptions({ input: { runId } }),
			staleTime: live ? LIVE_ENERGY_STALE_MS : ENDED_ENERGY_STALE_MS,
			meta: { quietErrors: true },
		}),
		runForecast: (runId: string, live: boolean) => ({
			...orpc.dashboard.runForecast.queryOptions({ input: { runId } }),
			enabled: live,
			refetchInterval: live ? FORECAST_POLL_MS : (false as const),
			meta: { quietErrors: true },
		}),
		flowRoutes: (projectId: string, flowName: string) => ({
			...orpc.dashboard.flowRoutes.queryOptions({
				input: { projectId, flowName, timeZone: readerTimeZone() },
			}),
			staleTime: ROUTES_STALE_MS,
			meta: { quietErrors: true },
		}),
		profileEnergy: (input: ProfileEnergyInput) => ({
			...orpc.dashboard.profileEnergy.queryOptions({ input }),
			staleTime: PROFILE_ENERGY_STALE_MS,
			meta: { quietErrors: true },
		}),
	};
}
