import type { ApiQueryUtils } from "../api";
import { readerTimeZone } from "../dashboard";

const POLL_MS = 60_000;

export function createScheduleQueries(orpc: ApiQueryUtils) {
	return {
		list: (projectId: string) =>
			orpc.schedules.list.queryOptions({ input: { projectId } }),
		listLive: (projectId: string) => ({
			...orpc.schedules.list.queryOptions({ input: { projectId } }),
			refetchInterval: POLL_MS,
			meta: { quietRefetchErrors: true },
		}),
		preview: (cron: string) =>
			orpc.schedules.preview.queryOptions({
				input: { cron, timeZone: readerTimeZone() },
			}),
	};
}
