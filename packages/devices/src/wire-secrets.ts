import type { createDevices } from "./devices";
import type { DevicesDeps } from "./devices-runtime";
import type { Handover } from "./handover";
import type { DeviceLinks, HostLinks } from "./links";
import { wireSecrets as wireSecretsSlice } from "./secrets";
import type { PeerEngine } from "./wire-peers-engine";

export type SecretsOfDevices = Pick<
	Parameters<typeof createDevices>[0],
	"personalSecrets" | "projectSecrets" | "secretMoves" | "moves"
>;

export function wireSecretCalls(
	deps: Pick<DevicesDeps, "ownSecrets" | "ownerId">,
	hostLinks: HostLinks,
) {
	return wireSecretsSlice({
		hostLinks,
		own: deps.ownSecrets,
		ownerId: deps.ownerId,
	}).serve;
}

export function wireSecrets(
	deps: Pick<
		DevicesDeps,
		"db" | "secretsKey" | "ownerId" | "self" | "ownSecrets"
	>,
	engine: PeerEngine,
	at: {
		hostLinks: HostLinks;
		links(): DeviceLinks;
		handover: Pick<Handover, "hub">;
	},
) {
	return wireSecretsSlice({
		hostLinks: at.hostLinks,
		own: deps.ownSecrets,
		ownerId: deps.ownerId,
	}).keep({
		db: deps.db,
		secretsKey: deps.secretsKey,
		selfId: deps.self.id,
		links: at.links,
		places: {
			spaceOf: (projectId) => engine.projects.spaceOf(projectId),
			runPlace: (runId) => engine.runPlace(runId),
		},
		hostOf: (spaceId) => engine.hostSpaces.hostOf(spaceId),
		devices: engine.devices,
		work: at.handover.hub,
		offersInto: async (deviceId, spaceId) =>
			(await engine.offers.list(spaceId)).some(
				(offer) => offer.deviceId === deviceId,
			),
	});
}
