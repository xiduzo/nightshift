import type { SpaceKeeper } from "../../application/ports";

export function inMemorySpaceKeeper() {
	const hosts = new Map<string, string>();
	const links = new Set<string>();
	const twin = {
		hostedBy(spaceId: string, hostId: string) {
			hosts.set(spaceId, hostId);
		},
		link(spaceId: string, up: boolean) {
			if (up) links.add(spaceId);
			else links.delete(spaceId);
		},

		async hostedElsewhere(spaceId: string) {
			return hosts.has(spaceId);
		},
		async reachable(spaceId: string) {
			return hosts.has(spaceId) && links.has(spaceId);
		},
		async hostOf(spaceId: string) {
			return hosts.get(spaceId) ?? null;
		},
	};
	return twin satisfies SpaceKeeper;
}

export type InMemorySpaceKeeper = ReturnType<typeof inMemorySpaceKeeper>;
