import { listedThroughOffers } from "./through-offers";

type Copy<P> = { deviceId: string; name: string | null; profiles: P[] };

export function othersPaired<
	D extends { id: string; revokedAt: number | null },
>(paired: readonly D[], selfId: string): D[] {
	return paired.filter((d) => d.revokedAt === null && d.id !== selfId);
}

export function fromHost<
	P,
	D extends { deviceId: string; offers?: string[]; profiles?: P[] },
>(
	listed: readonly D[],
	copies: readonly Copy<P>[],
	selfId: string,
): (D & { thisDevice: false })[] {
	const copyOf = new Map(copies.map((c) => [c.deviceId, c]));
	return listed
		.filter((d) => d.deviceId !== selfId)
		.map((d) => {
			const profiles =
				d.profiles ??
				(listedThroughOffers(d) ? undefined : copyOf.get(d.deviceId)?.profiles);
			return {
				...d,
				thisDevice: false,
				...(profiles ? { profiles } : {}),
			};
		});
}

export function fromCopies<P>(
	copies: readonly Copy<P>[],
	known: {
		deviceName(deviceId: string): string | null;
		hasProject(deviceId: string): boolean;
	},
) {
	return copies.map((copy) => ({
		deviceId: copy.deviceId,
		name: copy.name ?? known.deviceName(copy.deviceId) ?? "Device",
		thisDevice: false,
		online: false,
		hasClone: known.hasProject(copy.deviceId),
		profiles: copy.profiles,
	}));
}
