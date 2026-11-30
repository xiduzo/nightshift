import { throughOffers } from "./through-offers";

type Offer = {
	deviceId: string;
	deviceName: string;
	profile: string;
	profileName: string;
};

type Choice = { id: string; name: string; kind: "agent" };

export type Offered = { offers: string[]; profiles: Choice[] };

export function offered(
	offers: readonly Pick<Offer, "profile" | "profileName">[],
): Offered {
	return {
		offers: offers.map((o) => o.profileName),
		profiles: offers.map((o) => ({
			id: o.profile,
			name: o.profileName,
			kind: "agent",
		})),
	};
}

export function offeringDevices(
	offers: readonly Offer[],
	known: ReadonlySet<string>,
): ({ deviceId: string; name: string } & Offered)[] {
	const byDevice = new Map<string, Offer[]>();
	for (const offer of offers) {
		if (known.has(offer.deviceId)) continue;
		const own = byDevice.get(offer.deviceId);
		if (own) own.push(offer);
		else byDevice.set(offer.deviceId, [offer]);
	}
	return [...byDevice].map(([deviceId, own]) => ({
		deviceId,
		name: own[0]?.deviceName ?? "",
		...offered(own),
	}));
}

export function standsOffered(
	paired: { ownerId: string; revokedAt: number | null } | null,
	personId: string,
): boolean {
	return (
		!paired ||
		(paired.revokedAt === null && throughOffers(personId, paired.ownerId))
	);
}
