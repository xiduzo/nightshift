import { type HostApi, useLiveCache } from "./use-live-cache";

export function useRunActed(
	host: Pick<HostApi, "orpc">,
): (runId: string) => void {
	return useLiveCache(host.orpc).runActed;
}
