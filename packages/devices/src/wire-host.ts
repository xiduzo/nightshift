import type { DeviceCopies } from "@nightshift/engine/settings";
import type { HomeMembership } from "./devices";
import { wireHost as bindHost, createDevices, type Host } from "./devices";
import type { DevicesDeps } from "./devices-runtime";
import { createHostExchange } from "./exchange";
import type { Handover } from "./handover";
import type { DeviceKeyStore, DeviceLinks, HostLinks } from "./links";
import type { Reach } from "./reach";
import type { PeerEngine } from "./wire-peers-engine";
import type { SecretsOfDevices } from "./wire-secrets";

export function wireHost(
	deps: Pick<DevicesDeps, "auth" | "db" | "settings" | "self" | "disconnect">,
	engine: PeerEngine,
	at: {
		devicesPage: string;
		fingerprint: string | null;
		handover: Pick<Handover, "pending">;
	},
): Host {
	return bindHost({
		auth: deps.auth,
		db: deps.db,
		registry: engine.devices,
		settings: deps.settings,
		self: deps.self,
		devicesPage: at.devicesPage,
		fingerprint: at.fingerprint,
		disconnect: deps.disconnect,
		forgetClones: (deviceId) => engine.projects.forgetDevice(deviceId),
		pending: at.handover.pending,
	});
}

export function wireHostExchange(
	deps: Pick<DevicesDeps, "db" | "self" | "ownerId">,
	engine: PeerEngine,
	handover: Pick<Handover, "hub">,
) {
	return createHostExchange({
		db: deps.db,
		engine,
		registry: engine.devices,
		selfId: deps.self.id,
		ownerId: deps.ownerId,
		work: handover.hub,
	});
}

export function wireDevices(
	deps: Pick<DevicesDeps, "db" | "settings" | "self">,
	engine: PeerEngine,
	at: {
		host: Host;
		links: DeviceLinks;
		hostLinks: HostLinks;
		secrets: SecretsOfDevices;
		keys: DeviceKeyStore;
		machine: string | null;
		keysOf(deviceId: string): Promise<DeviceKeyStore>;
		localOnly: boolean;
		reach: Reach;
		fingerprint: string | null;
		copies: DeviceCopies;
		membership: HomeMembership;
	},
) {
	const { self } = deps;
	return createDevices({
		host: at.host,
		links: at.links,
		hostLinks: at.hostLinks,
		...at.secrets,
		hostSpaces: engine.hostSpaces,
		keys: at.keys,
		identity: {
			machine: at.machine,
			keysOf: at.keysOf,
			adopt: (deviceId, walkerSeq) => engine.devices.adopt(deviceId, walkerSeq),
		},
		localOnly: at.localOnly,
		settings: deps.settings,
		self: { id: self.id, name: self.name, platform: process.platform },
		reach: at.reach,
		fingerprint: at.fingerprint,
		copies: at.copies,
		keptDocument: (deviceId) => engine.keptDevice(deviceId),
		membership: at.membership,
	});
}
