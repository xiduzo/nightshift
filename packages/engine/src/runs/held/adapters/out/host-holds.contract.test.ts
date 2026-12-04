import type { HeldStartView } from "../../../../contract";
import { hostHoldsContract } from "./host-holds.contract";
import { inMemoryHostHolds } from "./in-memory-host-holds";
import { relayHostHolds } from "./relay-host-holds";

hostHoldsContract(
	"in memory",
	() => {
		const host = inMemoryHostHolds();
		return { host, keeps: host.keeps, asked: () => host.asked };
	},
	() => {
		const host = inMemoryHostHolds();
		host.unreachable();
		return host;
	},
);

hostHoldsContract(
	"over a Host's Link",
	() => {
		const kept = new Map<string, HeldStartView[]>();
		const asked: string[] = [];
		return {
			host: relayHostHolds({
				directory: { hostedElsewhere: async (spaceId) => kept.has(spaceId) },
				relay: {
					heldStarts: async ({ spaceId, projectId }) =>
						(kept.get(spaceId) ?? []).filter(
							(held) => projectId === undefined || held.projectId === projectId,
						),
					startHeldNow: async ({ holdId }) => {
						asked.push(`start ${holdId}`);
						return { runId: `run-of-${holdId}` };
					},
					cancelHeld: async ({ holdId }) => {
						asked.push(`cancel ${holdId}`);
					},
				},
			}),
			keeps: (spaceId, holds) => kept.set(spaceId, holds),
			asked: () => asked,
		};
	},
	() => relayHostHolds({ directory: { hostedElsewhere: async () => true } }),
);
