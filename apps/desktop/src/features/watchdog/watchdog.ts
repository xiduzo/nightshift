import { HEALTH_STALE_AFTER_MS } from "@nightshift/daemon";

import type { WatchdogMessage } from "./watchdog-worker";

export function startWatchdog(
	options: { checkEveryMs?: number; staleAfterMs?: number } = {},
): { heartbeat(at: number): void; terminate(): void } {
	const worker = new Worker(new URL("./watchdog-worker.ts", import.meta.url));
	worker.postMessage({
		kind: "start",
		checkEveryMs: options.checkEveryMs ?? 15_000,
		staleAfterMs: options.staleAfterMs ?? HEALTH_STALE_AFTER_MS,
	} satisfies WatchdogMessage);
	return {
		heartbeat: (at) =>
			worker.postMessage({ kind: "heartbeat", at } satisfies WatchdogMessage),
		terminate: () => worker.terminate(),
	};
}
