import type { Database } from "@nightshift/db";
import type { ProfileSettings } from "@nightshift/flows";
import type { DeviceDirectory } from "./contract";
import type { Device, StepMarks } from "./device";
import type { FlowDocuments, SpaceDocuments } from "./documents";
import type { Git } from "./git";
import type { PeersFactory } from "./peers";
import type { PausedHere } from "./schedules";
import type { PullRequestReader } from "./scores";
import type { RunSettings } from "./settings";
import type { MoveRows, ProjectsMoved } from "./space-move";
import type { UsageNotes } from "./usage";

export type EngineOptions = {
	db: Database;
	walkerId?: string;
	directory: DeviceDirectory;
	device: Device;
	stepMarks: Pick<StepMarks, "stepOf">;
	peers: PeersFactory;
	dataDir: string;
	usage?: UsageNotes;
	maxConcurrentRuns?: number;
	maxStepsPerRun?: number;
	scheduler?: false | { signal?: AbortSignal };
	github?: PullRequestReader;
	settings?: () => RunSettings;
	profileFor?: (id: string) => ProfileSettings | null;
	spaceDocuments?: SpaceDocuments;
	flowDocuments?: FlowDocuments;
	git?: Git;
	secret?: (
		name: string,
		project: { spaceId: string; projectId: string },
	) => Promise<string | undefined>;
	moveRows?: readonly MoveRows[];
	pausedHere?: PausedHere;
	projectsMoved?: (move: ProjectsMoved) => Promise<void>;
};
