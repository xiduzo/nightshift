import type { Change } from "../changes";
import { type HostApi, useLiveCache } from "./use-live-cache";

export function useChanged(
	host: Pick<HostApi, "orpc">,
): (...changes: Change[]) => void {
	return useLiveCache(host.orpc).changed;
}
