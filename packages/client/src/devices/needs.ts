import type { DevicesOverview, SpaceDevice } from "./types";

export type KnownComputer = {
	id: string;
	name: string;
	online: boolean | null;
};

export function knownComputers(
	overview: DevicesOverview | undefined,
	space: readonly SpaceDevice[] | undefined,
): KnownComputer[] {
	const host = overview?.thisComputer;
	return [
		...(host ? [{ id: host.id, name: host.name, online: true }] : []),
		...(space ?? []).map((device) => ({
			id: device.id,
			name: device.name,
			online: device.thisDevice ? true : device.online,
		})),
		...(overview?.devices ?? []).map((device) => ({
			id: device.id,
			name: device.name,
			online: device.revokedAt === null && device.online,
		})),
	];
}

export function offlineNeeds(
	flow: { ids: readonly string[] },
	known: readonly KnownComputer[],
): string[] {
	const offline = new Set<string>();
	for (const id of flow.ids) {
		const computer = known.find((one) => one.id === id);
		if (computer?.online === false) offline.add(computer.name);
	}
	return [...offline];
}
