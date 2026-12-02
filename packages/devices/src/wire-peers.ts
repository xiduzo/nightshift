import type { Database } from "@nightshift/db";
import {
	type ArchiveHost,
	createSpaceArchive,
	type DeviceProfile,
	memberName,
	memberRole,
	type PeerContext,
	type PeerProjects,
	type Peers,
	type SpaceArchive,
} from "@nightshift/engine";
import type { DeviceCopies } from "@nightshift/engine/settings";
import type { HostRelay, RunCommand, WorkRelay } from "./contract";
import {
	type DeviceOffer,
	type DevicePresence,
	type DeviceRegistry,
	type EngineOffers,
	type OfferAdmission,
	type OfferUse,
	wireOffers,
	wirePlacement,
	wireRegistry,
} from "./devices";
import { createRunHistoryExchange, type RunHistoryExchange } from "./exchange";
import { createHostSpaces, type HostSpaces } from "./links";
import { createPrivatePaths, createWalkers } from "./peers";

export type PeerOptions = {
	relay?: HostRelay;
	archive?: SpaceArchive;
	work?: WorkRelay;
	ownOffers?: () => readonly DeviceOffer[];
	ownProfiles?: () => readonly DeviceProfile[];
	isHost?: () => boolean;
	copies?: Pick<DeviceCopies, "list">;
	mayUseOffers?: (spaceId: string, personId: string) => Promise<boolean>;
	offerUse?: OfferUse;
	presence?: DevicePresence;
};

export type SpaceMembers = {
	role(spaceId: string, personId: string): Promise<string | null>;
	name(spaceId: string, personId: string): Promise<string | null>;
};

export type BuiltPeers = {
	port: Peers;
	registry: DeviceRegistry;
	exchange: RunHistoryExchange;
	hostSpaces: HostSpaces;
	members: SpaceMembers;
	offers: EngineOffers;
	admission: OfferAdmission;
	projects: PeerProjects;
	keptDevice: PeerContext["keptDevice"];
	archive: SpaceArchive;
	deviceRows: PeerContext["deviceRows"];
	runPlace: PeerContext["history"]["runPlace"];
};

const ALONE: ArchiveHost = {
	archivePut: async () => false,
	archiveGet: async () => null,
};

export function createPeers(
	context: PeerContext,
	own: { db: Database; dataDir: string },
	options: PeerOptions = {},
): BuiltPeers {
	const { device, history, documents, now } = context;
	const { db, dataDir } = own;
	const { relay } = options;
	const rows = wireRegistry({ db });
	const registry = rows.paired({
		logFact: context.logFact,
		history,
		deviceRows: context.deviceRows,
		now,
		...(options.presence ? { presence: options.presence } : {}),
	});
	const hostSpaces = createHostSpaces(db);

	const offersWire = wireOffers();
	const offeredSessions = offersWire.createOfferedSessions();
	const work = options.work && offeredSessions.relay(options.work);
	const admission = offersWire.createOfferAdmission({
		db,
		selfOwnerId: registry.selfOwnerId,
		device,
		documents,
		projects: context.projects,
		runFolders: context.runFolders,
		...(options.ownOffers ? { ownOffers: options.ownOffers } : {}),
		profileFor: context.profiles.here,
		...(options.offerUse ? { use: options.offerUse } : {}),
		sessions: offeredSessions,
	});

	const placement = wirePlacement({
		db,
		here: {
			device,
			walkerId: context.walkerId,
			deviceFor: admission.deviceFor,
			offersHere: admission.inForce,
			ownProfiles: () => options.ownProfiles?.() ?? null,
			isHost: () => options.isHost?.() ?? false,
		},
		registry,
		documents,
		hostSpaces,
		projects: context.projects,
		profiles: context.profiles,
		flows: context.flows,
		work: work ?? null,
		relay: relay ?? null,
		copies: {
			list: async () => options.copies?.list() ?? [],
			kept: context.keptDevice,
		},
		mayUseOffers: (spaceId, personId) =>
			options.mayUseOffers?.(spaceId, personId) ?? Promise.resolve(false),
	});

	const hostOf = (spaceId: string) => hostSpaces.hostOf(spaceId);
	const archive = options.archive ?? createSpaceArchive(dataDir);
	archive.connect(relay ?? ALONE);
	const exchange = createRunHistoryExchange({
		db,
		archive,
		context,
		hostSpaces,
		...(relay?.follow ? { upstream: relay.follow.bind(relay) } : {}),
	});

	const offers = offersWire.createEngineOffers({
		ready: context.ready,
		documents,
		logFact: context.logFact,
		deviceId: device.id,
		now,
		hostOf,
		...(relay ? { relay } : {}),
		async stopUnder(offer) {
			await Promise.all(
				offeredSessions.runsUnder(offer).map((runId) =>
					context.runs.stop(runId).catch((error) => {
						console.error(`The run ${runId} was not stopped:`, error);
					}),
				),
			);
		},
	});

	const port: Peers = {
		placement,
		offers: {
			schedulesWithOffers: offersWire.createScheduleOffers({
				db,
				documents,
				devicesFor: placement.devicesFor,
				keeper: async (spaceId) =>
					(await hostOf(spaceId)) ?? (await context.walkerId()),
				offersHere: admission.inForce,
				...(options.mayUseOffers ? { mayUseOffers: options.mayUseOffers } : {}),
			}),
		},
		runs: {
			walkers: createWalkers({
				names: (ids) => rows.listDeviceNames({ ids }),
				walkerId: context.walkerId,
				device,
				documents,
			}),
			pendingCommands: async (runIds) => {
				const byRun = new Map<
					string,
					Pick<RunCommand, "id" | "kind" | "createdAt">[]
				>();
				const onHosts = [...exchange.pendingOnHosts.of(runIds).values()];
				for (const c of [
					...(await exchange.commands.pendingOf(runIds)),
					...onHosts.flat(),
				]) {
					const pending = byRun.get(c.runId) ?? [];
					if (pending.some((known) => known.id === c.id)) continue;
					pending.push({ id: c.id, kind: c.kind, createdAt: c.createdAt });
					byRun.set(c.runId, pending);
				}
				for (const pending of byRun.values()) {
					pending.sort((x, y) => x.createdAt - y.createdAt);
				}
				return byRun;
			},
			stepEntries: (step, afterSeq, signal) =>
				exchange.feeds.entries(step, afterSeq, signal),
			async keepWalk(files) {
				for (const file of files) await archive.put(file);
			},
			async archived(ref) {
				const known =
					ref.kind === "checkpoint" ? null : await context.runs.stepStamp(ref);
				return archive.read(ref, known);
			},
			unsent: (runIds) => exchange.unsent(runIds),
		},
		...(relay ? { relay } : {}),
		pathsFor: createPrivatePaths({ db, registry, ownerId: context.ownerId }),
	};

	const members: SpaceMembers = {
		role: async (spaceId, personId) =>
			memberRole(await documents.open(spaceId), personId),
		name: async (spaceId, personId) =>
			memberName(await documents.open(spaceId), personId),
	};

	return {
		port,
		registry,
		exchange,
		hostSpaces,
		members,
		offers,
		admission,
		projects: context.projects,
		keptDevice: context.keptDevice,
		archive,
		deviceRows: context.deviceRows,
		runPlace: (runId) => history.runPlace(runId),
	};
}
