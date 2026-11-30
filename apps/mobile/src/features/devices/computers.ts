import { type DevicesOverview, platformName } from "@nightshift/client";

export type Computer = {
	id: string;
	name: string;
	system: string;
	online: boolean;
	lastSeenAt: number | null;
	isHost: boolean;
};

export function computersOf(
	overview: DevicesOverview,
	hostAnswers = true,
): Computer[] {
	const host = overview.thisComputer;
	const paired = overview.devices
		.filter((device) => device.revokedAt === null)
		.map((device) => ({
			id: device.id,
			name: device.name,
			system: platformName(device.platform),
			online: device.online,
			lastSeenAt: device.lastSeenAt,
			isHost: false,
		}))
		.sort(
			(a, b) =>
				Number(b.online) - Number(a.online) || a.name.localeCompare(b.name),
		);
	return host
		? [
				{
					id: host.id,
					name: host.name,
					system: platformName(host.platform),
					online: hostAnswers,
					lastSeenAt: null,
					isHost: true,
				},
				...paired,
			]
		: paired;
}

export function onlineSummary(
	computers: readonly Pick<Computer, "online">[],
): string {
	const online = computers.filter((computer) => computer.online).length;
	if (computers.length === 1) {
		return online === 1
			? "Your computer is online"
			: "Your computer is offline";
	}
	return `${online} of ${computers.length} online`;
}
