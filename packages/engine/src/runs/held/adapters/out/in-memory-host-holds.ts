import { type HeldStartView, HostUnreachableError } from "../../../../contract";
import type { HostHolds } from "../../application/ports";

export function inMemoryHostHolds() {
	const kept = new Map<string, HeldStartView[]>();
	let reachable = true;
	const twin = {
		asked: [] as string[],
		keeps(spaceId: string, holds: HeldStartView[]) {
			kept.set(spaceId, holds);
		},
		unreachable() {
			reachable = false;
		},

		async hostedElsewhere(spaceId: string) {
			return kept.has(spaceId);
		},
		async list({
			spaceId,
			projectId,
		}: {
			spaceId: string;
			projectId?: string;
		}) {
			if (!reachable) return [];
			return (kept.get(spaceId) ?? []).filter(
				(held) => projectId === undefined || held.projectId === projectId,
			);
		},
		async startNow({ holdId }: { spaceId: string; holdId: string }) {
			if (!reachable) throw new HostUnreachableError();
			twin.asked.push(`start ${holdId}`);
			return { runId: `host-run-${holdId}` };
		},
		async cancel({ holdId }: { spaceId: string; holdId: string }) {
			if (!reachable) throw new HostUnreachableError();
			twin.asked.push(`cancel ${holdId}`);
		},
	};
	return twin satisfies HostHolds;
}
