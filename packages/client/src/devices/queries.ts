import type { ApiQueryUtils } from "../api";

const OVERVIEW_POLL_MS = 5_000;
const SPACE_POLL_MS = 10_000;
const OFFERS_POLL_MS = 10_000;

export function createDeviceQueries(orpc: ApiQueryUtils) {
	return {
		overview: () => orpc.devices.list.queryOptions(),
		overviewLive: () => ({
			...orpc.devices.list.queryOptions(),
			refetchInterval: OVERVIEW_POLL_MS,
			meta: { quietRefetchErrors: true },
		}),
		phonesLive: () => ({
			...orpc.devices.phones.queryOptions(),
			refetchInterval: SPACE_POLL_MS,
			meta: { quietRefetchErrors: true },
		}),
		spaceLive: () => ({
			...orpc.devices.space.queryOptions(),
			refetchInterval: SPACE_POLL_MS,
			meta: { quietRefetchErrors: true },
		}),
	};
}

export function createOfferQueries(orpc: ApiQueryUtils) {
	return {
		list: () => orpc.offers.list.queryOptions(),
		listLive: () => ({
			...orpc.offers.list.queryOptions(),
			refetchInterval: OFFERS_POLL_MS,
			meta: { quietRefetchErrors: true },
		}),
	};
}
