import { roleAllows } from "@nightshift/auth";
import { memberRole } from "@nightshift/engine";
import { wireOffers as bindOffers, deviceOffers } from "./devices";
import type { DevicesDeps } from "./devices-runtime";
import type { PeerEngine } from "./wire-peers-engine";

export function engineOffersOf(
	deps: Pick<DevicesDeps, "document" | "profiles" | "spaces">,
) {
	return {
		ownOffers: () =>
			deviceOffers(
				deps.document,
				(profile) => deps.profiles.get(profile)?.name ?? null,
			),
		mayUseOffers: async (spaceId: string, personId: string) => {
			const role = memberRole(await deps.spaces.open(spaceId), personId);
			return role !== null && roleAllows(role, { offer: ["use"] });
		},
	};
}

export function wireOffers(
	deps: Pick<DevicesDeps, "db" | "document" | "profiles" | "self" | "ownerId">,
	engine: PeerEngine,
) {
	const { self } = deps;
	return bindOffers().createOffers({
		db: deps.db,
		engine,
		document: deps.document,
		profiles: deps.profiles,
		self: { id: self.id, name: self.name },
		ownerId: deps.ownerId,
		withdrawn: (spaceId, profile) =>
			engine.admission.withdrawn(spaceId, profile),
	});
}
