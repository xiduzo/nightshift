import {
	createEngine,
	type Engine,
	type EngineOptions,
	type PeerProjects,
	type SpaceArchive,
} from "@nightshift/engine";
import type { DeviceCopy } from "@nightshift/engine/settings";
import type { DeviceRegistry, EngineOffers, OfferAdmission } from "./devices";
import { commandMoves, type RunHistoryExchange } from "./exchange";
import type { HostSpaces } from "./links";
import {
	type BuiltPeers,
	createPeers,
	type PeerOptions,
	type SpaceMembers,
} from "./wire-peers";
import { deviceDirectory } from "./wire-peers-directory";
import { pausedHere } from "./wire-peers-paused";

export type PeerEngine = Engine & {
	readonly exchange: RunHistoryExchange;
	readonly hostSpaces: HostSpaces;
	readonly members: SpaceMembers;
	readonly devices: DeviceRegistry;
	readonly offers: EngineOffers;
	readonly admission: OfferAdmission;
	readonly projects: PeerProjects;
	keptDevice(deviceId: string): Promise<DeviceCopy | null>;
	readonly archive: SpaceArchive;
	readonly deviceRows: BuiltPeers["deviceRows"];
	readonly runPlace: BuiltPeers["runPlace"];
};

export type PeerEngineOptions = Omit<EngineOptions, "peers" | "directory"> &
	PeerOptions;

export function createPeerEngine(
	options: PeerEngineOptions,
	internals?: Parameters<typeof createEngine>[1],
): PeerEngine {
	const {
		work,
		ownOffers,
		ownProfiles,
		isHost,
		copies,
		mayUseOffers,
		offerUse,
		presence,
		relay,
		archive,
		...engineOptions
	} = options;
	let built: BuiltPeers | undefined;
	const engine = createEngine(
		{
			...engineOptions,
			directory: deviceDirectory(options.db),
			pausedHere: pausedHere(options.db),
			moveRows: [commandMoves(options.db), ...(options.moveRows ?? [])],
			peers: (context) => {
				built = createPeers(context, options, {
					...(relay ? { relay } : {}),
					...(archive ? { archive } : {}),
					...(work ? { work } : {}),
					...(ownOffers ? { ownOffers } : {}),
					...(ownProfiles ? { ownProfiles } : {}),
					...(isHost ? { isHost } : {}),
					...(copies ? { copies } : {}),
					...(mayUseOffers ? { mayUseOffers } : {}),
					...(offerUse ? { offerUse } : {}),
					...(presence ? { presence } : {}),
				});
				return built.port;
			},
		},
		internals,
	);
	if (!built) throw new Error("The engine did not make its peers.");
	const { exchange } = built;
	return {
		...engine,
		async dispose() {
			exchange.close();
			await engine.dispose();
		},
		exchange,
		hostSpaces: built.hostSpaces,
		members: built.members,
		devices: built.registry,
		offers: built.offers,
		admission: built.admission,
		projects: built.projects,
		keptDevice: built.keptDevice,
		archive: built.archive,
		deviceRows: built.deviceRows,
		runPlace: built.runPlace,
	};
}
