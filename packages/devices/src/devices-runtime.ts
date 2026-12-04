import type { Auth } from "@nightshift/auth";
import type { Database } from "@nightshift/db";
import type {
	Device,
	DeviceDocument,
	EngineOptions,
	FlowDocuments,
	KeyStoreKind,
	MoveRows,
	PersonalSecrets,
	ProjectSecrets,
	SpaceArchive,
	SpaceDocuments,
	SyncedDocuments,
} from "@nightshift/engine";
import type { ProfileStore, SettingsStore } from "@nightshift/engine/settings";
import type { HostClient, HostRelay } from "./contract";
import type { Devices, Host, Offers } from "./devices";
import type { HostExchange } from "./exchange";
import type { KeptDevices } from "./handover";
import type { LinkOptions, OpenDocumentChannel } from "./links";
import type { Reach } from "./reach";
import type { OwnSecrets } from "./secrets";
import type {
	createPeerEngine,
	PeerEngine,
	PeerEngineOptions,
} from "./wire-peers-engine";

export type DevicesRuntime = {
	engine: PeerEngine;
	host: Pick<Host, "keyOf" | "syncKey">;
	devices: Devices;
	hostExchange: HostExchange;
	offers: Offers;
	reach: Reach;
	serve: { hostname: string; tls?: { cert: string; key: string } };
	inStep: HostRelay["inStep"];
	personalSecrets: PersonalSecrets;
	projectSecrets: ProjectSecrets;
};

export type DevicesDeps = {
	dev?: boolean;
	devLinkHost?: boolean;
	machine?: string | null;
	auth: Auth;
	db: Database;
	env: {
		CORS_ORIGIN: string;
		NIGHTSHIFT_LISTEN?: string;
		NIGHTSHIFT_TLS_CERT?: string;
		NIGHTSHIFT_TLS_KEY?: string;
	};
	settings: SettingsStore;
	usage?: EngineOptions["usage"];
	profiles: ProfileStore;
	document: DeviceDocument;
	documents: SyncedDocuments;
	spaces: SpaceDocuments;
	flows: FlowDocuments;
	self: { id: string; name: string };
	ownerId: string;
	local: Device;
	stepMarks: PeerEngineOptions["stepMarks"];
	dataDir: string;
	archive: SpaceArchive;
	keyStore: { prefer?: KeyStoreKind };
	secretsKey: string;
	ownSecrets?: OwnSecrets;
	scheduler: PeerEngineOptions["scheduler"];
	secret?: PeerEngineOptions["secret"];
	disconnect(deviceId: string): void;
	moveRows?: readonly MoveRows[];
	projectsMoved?: PeerEngineOptions["projectsMoved"];
	kept: KeptDevices;
	hostClient?(address: string): HostClient;
	documentChannel?: OpenDocumentChannel;
	internals?: {
		engine?: Parameters<typeof createPeerEngine>[1];
		links?: LinkOptions;
		presenceMs?: number;
	};
};
