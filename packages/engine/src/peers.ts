import type { FlowSources, ProfileSettings } from "@nightshift/flows";
import type { WalkFile, WalkRef } from "./archive";
import type { Actor, OffersPort, Relay, RowBatch } from "./contract";
import type { Device } from "./device";
import type { SpaceDocuments } from "./documents";
import type { WalkFiles } from "./graph";
import type {
	CopyStamp,
	EnginePayloads,
	EventWrites,
	LandedScope,
	RunHistory,
	TranscriptEntry,
} from "./log";
import type { Projects } from "./projects";
import type { FeedStep, PendingCommand, RunWalker } from "./read";
import type { RunFolders } from "./run-folders";
import type { PlacementPort } from "./runs";
import type { DeviceCopy } from "./settings";

export type Peers = {
	placement: PlacementPort;
	offers: OffersPort;
	runs: RunsPort;
	relay?: Relay;
	pathsFor(
		spaceId: string,
		actor: Actor,
	): Promise<<T extends WithPaths>(summary: T) => Promise<T>>;
};

export type PeerContext = {
	device: Device;
	walkerId(): Promise<string>;
	ownerId(): string | null;
	ready: Promise<void>;
	now(): number;
	documents: SpaceDocuments;
	projects: PeerProjects;
	runFolders: Pick<RunFolders, "path">;
	flows(projectId: string): Promise<FlowSources>;
	profiles: PeerProfiles;
	keptDevice(deviceId: string): Promise<DeviceCopy | null>;
	history: PeerHistory;
	runs: PeerRuns;
	logFact(fact: PeerFact, writes?: Pick<EventWrites, "before">): Promise<void>;
	deviceRows: DeviceRows;
};

export type DeviceRows = {
	forget(deviceId: string): RowBatch;
	adopt(move: {
		from: string;
		to: string;
		lastSeq: number;
		joined: Extract<PeerFact, { type: "DeviceJoined" }> | null;
	}): RowBatch;
};

type PeerFactType =
	| "DeviceJoined"
	| "DeviceRevoked"
	| "DeviceOnline"
	| "DeviceOffline"
	| "OfferMade"
	| "OfferWithdrawn";

export type PeerFact = {
	[T in PeerFactType]: {
		type: T;
		spaceId: string;
		payload: EnginePayloads[T];
	};
}[PeerFactType];

type PeerProjectSpaces = {
	spaceOf(projectId: string): Promise<string | null>;
};

export type PeerProjects = PeerProjectSpaces &
	Pick<
		Projects,
		| "find"
		| "ofSpace"
		| "matching"
		| "clones"
		| "clonePath"
		| "recordClone"
		| "setClones"
		| "clonedHere"
		| "forgetDevice"
		| "addFromRemote"
		| "defineWithoutFolder"
		| "take"
	>;

export type PeerProfiles = {
	here(id: string): ProfileSettings | null;
	lastKnown(
		deviceId: string,
	): Promise<Map<string, { name: string; settings: ProfileSettings }> | null>;
};

export type PeerHistory = RunHistory & {
	onLanded(listener: () => void, scope?: LandedScope): () => void;
};

export type PeerRuns = WalkFiles & {
	stepStamp(step: FeedStep): Promise<CopyStamp | null>;
	takeOver(runId: string): Promise<void>;
	stop(runId: string): Promise<void>;
};

export type PeersFactory = (context: PeerContext) => Peers;

export type RunsPort = {
	walkers(
		spaceId: string,
		ids: readonly string[],
	): Promise<Map<string, RunWalker>>;
	pendingCommands(
		runIds: readonly string[],
	): Promise<Map<string, PendingCommand[]>>;
	stepEntries(
		step: FeedStep,
		afterSeq: number,
		signal: AbortSignal,
	): AsyncIterable<TranscriptEntry>;
	keepWalk(files: readonly WalkFile[]): Promise<void>;
	archived(ref: WalkRef): Promise<string | null>;
	unsent(runIds: readonly string[]): Promise<Set<string>>;
};

export type WithPaths = {
	device: { id: string; thisDevice: boolean };
	worktreePath: string;
	takeOverCommand?: string | null;
};
