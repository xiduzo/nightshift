import type { HostRelay } from "../../../contract";
import type { OfferRef } from "../domain/offered-sessions";
import { type OfferDocument, unpublishOffer } from "../domain/offers";

export type RetractOfferInput = {
	spaceId: string;
	deviceId: string;
	profile: string;
	by: string | null;
};

export type RetractOfferPorts = {
	ready: Promise<unknown>;
	open(spaceId: string): Promise<OfferDocument>;
	hostOf(spaceId: string): Promise<string | null>;
	deviceId: string;
	relay?: Pick<HostRelay, "withdrawOffer">;
	logWithdrawn(input: RetractOfferInput): Promise<void>;
	stopUnder(offer: OfferRef): Promise<void>;
	unreachable(): never;
};

export const retractOffer =
	(ports: RetractOfferPorts) =>
	async (input: RetractOfferInput): Promise<void> => {
		await ports.ready;
		const { spaceId, deviceId, profile, by } = input;
		const stop = { spaceId, deviceId, profile };
		if ((await ports.hostOf(spaceId)) !== null) {
			if (!ports.relay || deviceId !== ports.deviceId) {
				ports.unreachable();
			}
			try {
				await ports.relay.withdrawOffer({ spaceId, profile });
			} finally {
				await ports.stopUnder(stop);
			}
			return;
		}
		const document = await ports.open(spaceId);
		let removed = false;
		await document.change(() => {
			removed = unpublishOffer(document, deviceId, profile);
		});
		if (removed) await ports.logWithdrawn({ spaceId, deviceId, profile, by });
		await ports.stopUnder(stop);
	};
