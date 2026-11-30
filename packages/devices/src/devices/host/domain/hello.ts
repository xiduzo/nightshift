export type HelloSpace = { personal: boolean };

export function spacesForHello<T extends HelloSpace>(
	spaces: readonly T[],
	home: boolean,
): T[] {
	return home ? [...spaces] : spaces.filter((space) => !space.personal);
}

export type OwnDevice = {
	id: string;
	name: string;
	revokedAt: number | null;
	homeHost: string | null;
};

export function ownDevicesForHello(
	others: readonly OwnDevice[],
	self: { id: string; name: string },
	ownerOwnsHost: boolean,
	deviceId: string,
): { id: string; name: string }[] {
	const host = ownerOwnsHost ? [{ id: self.id, name: self.name }] : [];
	const listed = others
		.filter(
			(d) => d.id !== deviceId && d.revokedAt === null && d.homeHost !== null,
		)
		.map((d) => ({ id: d.id, name: d.name }));
	return [...host, ...listed];
}

export function isHomeDevice(homeHost: string | null): boolean {
	return homeHost !== null;
}
