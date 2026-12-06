import type { DeviceKeyAccess } from "@nightshift/auth";
import { user } from "@nightshift/db/schema";
import {
	createFlowDocuments,
	createSpaceDocuments,
	createSyncedDocuments,
	type FlowDocuments,
	HostUnreachableError,
	NIGHT_SHIFT,
	type SpaceDocuments,
	type SyncedDocuments,
} from "@nightshift/engine";
import {
	mustGit,
	type RunLog,
	type Sandbox,
	type TestEngineOptions,
	testRunLog,
} from "@nightshift/engine/testing";
import { now as timeNow } from "@nightshift/time";
import type { Caller, HostRelay, WorkRelay } from "../contract";
import type { HostExchange } from "../exchange";
import type { SyncedDocument } from "../links";
import { createRelay } from "../relay";
import { deviceDirectory } from "../wire-peers-directory";
import type { PeerEngine } from "../wire-peers-engine";
import { hostInMemory, linksTo } from "./host-in-memory";
import type { MemoryHost } from "./in-memory-host";
import { withPeers } from "./peers";
import { createTestPeerEngine } from "./test-peer-engine";

const PAIRED_ORIGIN = "https://github.com/nightshift-test/paired.git";
const PAIRED_REMOTE = "github.com/nightshift-test/paired";

export type PairedDevice = {
	engine: PeerEngine;
	log: RunLog;
	key: DeviceKeyAccess;
	caller(): Promise<Caller>;
	documents: SpaceDocuments;
	flows: FlowDocuments;
	synced: SyncedDocuments;
	projectOnDevice(
		projectId: string,
		options?: { clone?: boolean },
	): Promise<void>;
	syncWithHost(): Promise<void>;
};

export type PairedReplicas = {
	host: PeerEngine;
	device: PeerEngine;
	deviceLog: RunLog;
	hostExchange: HostExchange;
	hostSynced: SyncedDocuments;
	memory: MemoryHost;
	key: DeviceKeyAccess;
	caller(): Promise<Caller>;
	hostId: string;
	personId: string;
	documents: SpaceDocuments;
	flows: FlowDocuments;
	synced: SyncedDocuments;
	projectOnDevice: PairedDevice["projectOnDevice"];
	syncWithHost: PairedDevice["syncWithHost"];
	pair(sandbox: Sandbox, name: string): Promise<PairedDevice>;
};

export type PairedOptions = Partial<Pick<TestEngineOptions, "harnesses">> & {
	hostWalks?: boolean;
	hostWork?: WorkRelay;
};

export async function pairedReplicas(
	a: Sandbox,
	b: Sandbox,
	options: PairedOptions = {},
): Promise<PairedReplicas> {
	const harnesses = options.harnesses ?? {};
	await mustGit(a.repoPath, ["remote", "add", "origin", PAIRED_ORIGIN]);
	const replica = await hostInMemory(a, {
		harnesses,
		...(options.hostWork ? { hostWork: options.hostWork } : {}),
	});
	const { host, hostExchange, memory, hostId, personId, hello } = replica;

	async function pair(sandbox: Sandbox, name: string): Promise<PairedDevice> {
		await mustGit(sandbox.repoPath, ["remote", "add", "origin", PAIRED_ORIGIN]);
		const key = await replica.join(sandbox.deviceId, name);
		const synced = createSyncedDocuments({ db: sandbox.db });
		const documents = createSpaceDocuments({
			db: sandbox.db,
			directory: deviceDirectory(sandbox.db),
			documents: synced,
		});
		const flows = createFlowDocuments({ db: sandbox.db, documents: synced });
		const log = testRunLog(sandbox.db, {
			walkerId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
		});
		const channel = memory.documentChannel({
			address: "memory",
			key: replica.token(key),
			certificate: null,
			closed: () => {},
		});
		const relay = createRelay({
			engine: () => engine,
			registry: () => engine.devices,
			links: () =>
				linksTo(
					new Map([[hostId, memory.client(key)]]),
					new Map([[hostId, channel]]),
					() => {
						void listDocuments().catch(() => undefined);
					},
				),
			flows,
		});
		const engine: PeerEngine = createTestPeerEngine(
			withPeers({
				db: sandbox.db,
				harnesses,
				deviceId: sandbox.deviceId,
				dataDir: sandbox.dataDir,
				scheduler: false,
				spaceDocuments: documents,
				flowDocuments: flows,
				relay: startsOnHost(relay, options.hostWalks ?? false),
			}),
			{ runLog: log },
		);

		await replica.link(sandbox, key);
		const [local] = await sandbox.db.select().from(user);
		const listed = await hello(key);
		await engine.hostSpaces.update(
			{ id: hostId, name: "A" },
			listed.spaces,
			local?.id as string,
		);

		async function listDocuments(): Promise<SyncedDocument[]> {
			const listed: SyncedDocument[] = [];
			for (const spaceId of await engine.hostSpaces.ofHost(hostId)) {
				for (const document of await synced.ofSpace(spaceId)) {
					listed.push({ name: document.name, doc: document.doc });
				}
			}
			channel.sync(listed);
			return listed;
		}

		async function syncWithHost() {
			let before = "";
			for (let round = 0; round < 5; round++) {
				const listed = await listDocuments();
				const names = listed.map((document) => document.name);
				const end = timeNow() + 10_000;
				while (!channel.inStep(names)) {
					if (timeNow() >= end) {
						throw new Error(`${name}'s documents are not in step with A.`);
					}
					await Bun.sleep(5);
				}
				await synced.flush();
				const now = names.join(",");
				if (now === before) return;
				before = now;
			}
		}

		return {
			engine,
			log,
			key,
			caller: () => replica.caller(key),
			documents,
			flows,
			synced,
			async projectOnDevice(projectId, { clone: withClone = false } = {}) {
				const { remote } = await host.projects.find(projectId);
				await syncWithHost();
				if (!withClone) return;
				if (remote !== PAIRED_REMOTE) {
					throw new Error(
						`A's project ${projectId} is not of A's repository: the Device has no folder of it.`,
					);
				}
				const { spaceId } = await host.projects.find(projectId);
				await engine
					.space(spaceId, NIGHT_SHIFT)
					.addProject({ repoPath: sandbox.repoPath });
				await syncWithHost();
			},
			syncWithHost,
		};
	}

	const paired = await pair(b, "B");
	return {
		host,
		device: paired.engine,
		deviceLog: paired.log,
		hostExchange,
		hostSynced: replica.synced,
		memory,
		key: paired.key,
		caller: paired.caller,
		hostId,
		personId,
		documents: paired.documents,
		flows: paired.flows,
		synced: paired.synced,
		syncWithHost: paired.syncWithHost,
		projectOnDevice: paired.projectOnDevice,
		pair,
	};
}

function startsOnHost(relay: HostRelay, hostWalks: boolean): HostRelay {
	if (hostWalks) return relay;
	return {
		...relay,
		async reachable() {
			return false;
		},
		async startRun() {
			throw new HostUnreachableError();
		},
	};
}
