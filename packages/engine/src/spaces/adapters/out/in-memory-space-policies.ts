import type { SpacePolicies } from "../../application/ports";

export function inMemorySpacePolicies() {
	const usage = new Map<string, boolean | undefined>();
	const hosted = new Set<string>();
	const twin = {
		add(spaceId: string, enabled?: boolean) {
			usage.set(spaceId, enabled);
		},
		hostedElsewhere(spaceId: string) {
			hosted.add(spaceId);
			if (!usage.has(spaceId)) usage.set(spaceId, undefined);
		},
		usageOf(spaceId: string) {
			return usage.get(spaceId);
		},
		async setUsage(spaceId: string, enabled: boolean) {
			if (hosted.has(spaceId)) return false;
			usage.set(spaceId, enabled);
			return true;
		},
		async usageOn() {
			return [...usage.values()].map((enabled) => enabled !== false);
		},
	};
	return twin satisfies SpacePolicies;
}

export type InMemorySpacePolicies = ReturnType<typeof inMemorySpacePolicies>;
