import type { Actor } from "../../../contract";
import type { RunRow, WaitReason } from "../../../log";
import type {
	AnsweredGate,
	OpenGate,
	ProjectRuns,
	RunDetail,
	RunPage,
	RunStreamItem,
	RunSummary,
	RunTrace,
	StepDetail,
	StepTranscript,
} from "../../../read";
import type { RunStatus } from "../../../run-status";
import type { RunPath } from "../domain/run-path";

type RunPlace = {
	id: string;
	status: RunStatus;
	wakeAt: number | null;
	waitReason: WaitReason | null;
	walkedHere: boolean;
	stepsHere: boolean;
};

type WalkedPath = RunPath<Pick<RunSummary["metrics"], "models" | "computer">>;

export type RunViews = {
	listRuns(
		spaceId: string,
		projectId?: string,
		page?: RunPage,
	): Promise<RunSummary[]>;
	runSummary(spaceId: string, runId: string): Promise<RunSummary | null>;
	projectRuns(
		spaceId: string,
		read?: { now: number; timeZone: string },
	): Promise<Map<string, ProjectRuns>>;
	getRun(row: RunRow): Promise<RunDetail>;
	runPaths(
		spaceId: string,
		runIds: readonly string[],
	): Promise<Map<string, WalkedPath>>;
	getStep(row: RunRow, stepId: string): Promise<StepDetail>;
	stepTranscript(
		row: RunRow,
		stepId: string,
		signal: AbortSignal,
	): Promise<StepTranscript>;
	runStatus(runId: string): Promise<RunStatus | null>;
	runHere(runId: string): Promise<RunPlace | null>;
	trace(runId: string, stepId?: string): Promise<RunTrace | null>;
	listGates(spaceId: string): Promise<OpenGate[]>;
	listAnsweredGates(spaceId: string, since: number): Promise<AnsweredGate[]>;
	watch(
		row: RunRow,
		signal: AbortSignal,
		afterSeq: number,
	): AsyncGenerator<RunStreamItem>;
};

type WithPaths = {
	device: { id: string; thisDevice: boolean };
	worktreePath: string;
	takeOverCommand?: string | null;
};

/** @filledBy devices */
export type PrivatePaths = {
	for(
		spaceId: string,
		actor: Actor,
	): Promise<<T extends WithPaths>(view: T) => Promise<T>>;
};
