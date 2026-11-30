import type { HostRelay, OfferCaps } from "../../../contract";
import {
	type OfferDocument,
	type SpaceOffer,
	publishOffer as writeOffer,
} from "../domain/offers";

export type PublishOfferInput = OfferCaps & {
	spaceId: string;
	deviceId: string;
	deviceName: string;
	profile: string;
	profileName: string;
	by: string | null;
};

export type PublishOfferPorts = {
	ready: Promise<unknown>;
	open(spaceId: string): Promise<OfferDocument>;
	hostOf(spaceId: string): Promise<string | null>;
	deviceId: string;
	now(): number;
	relay?: Pick<HostRelay, "offer">;
	logMade(spaceId: string, offer: SpaceOffer): Promise<void>;
	unreachable(): never;
};

export const publishOffer =
	(ports: PublishOfferPorts) =>
	async (input: PublishOfferInput): Promise<void> => {
		await ports.ready;
		const { spaceId, by, ...offer } = input;
		if ((await ports.hostOf(spaceId)) !== null) {
			if (!ports.relay || offer.deviceId !== ports.deviceId) {
				ports.unreachable();
			}
			await ports.relay.offer({
				spaceId,
				profile: offer.profile,
				profileName: offer.profileName,
				deviceName: offer.deviceName,
				permissionCap: offer.permissionCap,
				sessionCap: offer.sessionCap,
			});
			return;
		}
		const document = await ports.open(spaceId);
		const written = { ...offer, offeredAt: ports.now(), by };
		await document.change(() => writeOffer(document, written));
		await ports.logMade(spaceId, written);
	};
