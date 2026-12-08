import {
	type Auth,
	type DeviceKeyAccess,
	type SyncDeviceKey,
	wireLocalSession,
} from "@nightshift/auth";
import type { Database } from "@nightshift/db";
import { hostLink, user } from "@nightshift/db/schema";
import {
	createFlowDocuments,
	createSpaceDocuments,
	createSyncedDocuments,
	documentRows,
	type FlowDocuments,
	type SpaceDocuments,
	type SyncedDocuments,
} from "@nightshift/engine";
import {
	createSettingsStore,
	type Sandbox,
	type TestEngineOptions,
	testRunLog,
} from "@nightshift/engine/testing";
import { PROTOCOL_VERSION } from "@nightshift/refusal";
import { now } from "@nightshift/time";
import type { Caller, HostClient, HostHello, WorkRelay } from "../contract";
import { servedDocuments, wireHost } from "../devices/host";
import { createHostExchange, type HostExchange } from "../exchange";
import {
	type DeviceLinks,
	deviceKeyStore,
	type Link,
	type OpenDocumentChannel,
} from "../links";
import { hostCall, translated } from "../links/from-host";
import { createRelay } from "../relay";
import { deviceDirectory } from "../wire-peers-directory";
import type { PeerEngine } from "../wire-peers-engine";
import { createWorkHub } from "../work";
import { inMemoryHost, type MemoryHost } from "./in-memory-host";
import { withPeers } from "./peers";
import { createTestPeerEngine } from "./test-peer-engine";

export type HostReplica = {
	host: PeerEngine;
	hostExchange: HostExchange;
	memory: MemoryHost;
	documents: SpaceDocuments;
	flows: FlowDocuments;
	synced: SyncedDocuments;
	hostId: string;
	personId: string;
	hello(key: DeviceKeyAccess): Promise<HostHello>;
	caller(key: DeviceKeyAccess): Promise<Caller>;
	join(deviceId: string, name: string): Promise<DeviceKeyAccess>;
	token(key: DeviceKeyAccess): string;
	link(
		replica: { db: Database; dataDir: string },
		key: DeviceKeyAccess,
	): Promise<void>;
};

export type HostReplicaOptions = Partial<
	Pick<TestEngineOptions, "harnesses">
> & {
	hostWork?: WorkRelay;
	askedHost?: () => string | null;
	deviceVersion?: () => number;
};

export async function hostInMemory(
	a: Sandbox,
	options: HostReplicaOptions = {},
): Promise<HostReplica> {
	const [owner] = await a.db.select().from(user);
	if (!owner) throw new Error("A has no owner.");
	const personId = owner.id;
	const hostId = a.deviceId;

	const synced = createSyncedDocuments({ db: a.db });
	const documents = createSpaceDocuments({
		db: a.db,
		directory: deviceDirectory(a.db),
		documents: synced,
	});
	const flows = createFlowDocuments({ db: a.db, documents: synced });
	const host: PeerEngine = createTestPeerEngine(
		withPeers({
			db: a.db,
			harnesses: options.harnesses ?? {},
			deviceId: a.deviceId,
			dataDir: a.dataDir,
			scheduler: false,
			spaceDocuments: documents,
			flowDocuments: flows,
			...(options.hostWork ? { work: options.hostWork } : {}),
			relay: createRelay({
				engine: () => host,
				registry: () => host.devices,
				links: () => linksTo(new Map()),
				flows,
			}),
		}),
		{
			runLog: testRunLog(a.db, { walkerId: a.deviceId, dataDir: a.dataDir }),
		},
	);
	const settings = createSettingsStore({
		document: await a.openDocument(),
		env: { NIGHTSHIFT_HOST: "on" },
	});
	const asHost = wireHost({
		auth: noAuth,
		db: a.db,
		registry: host.devices,
		settings,
		self: { id: hostId, name: "A" },
		devicesPage: "https://a.invalid/devices",
		fingerprint: null,
		disconnect: () => {},
		forgetClones: (deviceId) => host.projects.forgetDevice(deviceId),
	});
	const hostExchange = createHostExchange({
		db: a.db,
		engine: host,
		registry: host.devices,
		selfId: a.deviceId,
		ownerId: personId,
		work: createWorkHub(),
	});
	const keys = new Map<string, SyncDeviceKey>();
	const token = (key: DeviceKeyAccess) => `nsd_memory-${key.deviceId}`;
	const memory = inMemoryHost({
		exchange: hostExchange,
		...(options.deviceVersion ? { deviceVersion: options.deviceVersion } : {}),
		askedHost: options.askedHost ?? (() => hostId),
		admit: asHost.admit,
		hello: asHost.hello,
		revoke: asHost.revoke,
		documents: servedDocuments({
			db: a.db,
			documents: synced,
			rows: documentRows(a.db),
			registry: host.devices,
			deviceKey: async (sent) => keys.get(sent) ?? null,
			sessions: {
				auth: noAuth,
				localSession: wireLocalSession({
					auth: noAuth,
					db: a.db,
					personId,
				}),
				ownerId: personId,
				isThisComputer: () => false,
			},
		}),
	});

	return {
		host,
		hostExchange,
		memory,
		documents,
		flows,
		synced,
		hostId,
		personId,
		hello: asHost.hello,
		caller: (key) => asHost.admit(key, "sync", PROTOCOL_VERSION, hostId),
		token,
		async join(deviceId, name) {
			await host.devices.join({
				id: deviceId,
				name,
				platform: "test",
				ownerId: personId,
				homeHost: "https://a.invalid",
			});
			const key: DeviceKeyAccess = {
				keyId: `key-${deviceId}`,
				deviceId,
				personId,
				permissions: {
					sync: ["pull", "push"],
					relay: ["serve"],
					archive: ["put", "get"],
				},
			};
			keys.set(token(key), { deviceId, personId, home: true });
			return key;
		},
		async link(replica, key) {
			await replica.db.insert(hostLink).values({
				hostId,
				name: "A",
				addresses: JSON.stringify(["http://127.0.0.1:9"]),
				role: "home",
				personId,
				keyStore: "file",
			});
			const stored = await deviceKeyStore({
				dataDir: replica.dataDir,
				deviceId: key.deviceId,
				prefer: "file",
			});
			await stored.set(hostId, token(key));
		},
	};
}

const noAuth = new Proxy({} as Auth, {
	get() {
		throw new Error("Pairing and sessions are not served in memory.");
	},
});

export function linksTo(
	clients: Map<string, HostClient>,
	channels: Map<string, ReturnType<OpenDocumentChannel>> = new Map(),
	relist: () => void = () => {},
): DeviceLinks {
	const linkOf = (hostId: string, raw: HostClient): Link => {
		const client = translated(raw);
		return {
			hostId,
			state: () => ({ status: "online", address: "memory", since: 0 }),
			epoch: () => "memory",
			client: () => client,
			stream: () => {
				throw new Error("This link runs no streams in memory.");
			},
			call: (use, options) => hostCall(client, use, options),
			ready: async () => client,
			check: relist,
			async inStep(names, options = {}) {
				const channel = channels.get(hostId);
				if (!channel) {
					throw new Error("This link in memory syncs no documents.");
				}
				if (!channel.inStep(names)) relist();
				const end = now() + (options.timeoutMs ?? 10_000);
				while (true) {
					if (channel.inStep(names)) return true;
					if (now() >= end || options.signal?.aborted) return false;
					await Bun.sleep(20);
				}
			},
			close: async () => {},
		};
	};
	return {
		start: async () => {},
		add: async () => {},
		hosts: async () => [],
		get: (hostId) => {
			const client = clients.get(hostId);
			return client ? linkOf(hostId, client) : undefined;
		},
		close: async () => {},
	};
}
