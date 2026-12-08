import { now } from "@nightshift/time";
import type { LiveSpend } from "../state";

const PEER_SPEND_MS = 30 * 60_000;

export function peerSpends(
	live: Map<string, Map<string, LiveSpend>>,
	dropped: (runId: string) => void,
) {
	const heard = new Map<string, { runId: string; at: number }>();
	return {
		heard(spend: LiveSpend): void {
			heard.set(spend.sessionId, { runId: spend.runId, at: now() });
		},
		dropStale(): void {
			for (const [sessionId, { runId, at }] of heard) {
				const spends = live.get(runId);
				if (now() - at < PEER_SPEND_MS && spends?.has(sessionId)) continue;
				heard.delete(sessionId);
				if (spends?.delete(sessionId)) dropped(runId);
			}
		},
	};
}
