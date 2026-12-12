import type { Schedule, ScheduleIssue } from "@nightshift/flows";
import type { Artifact } from "./artifacts";
import type { AnswerCost } from "./assistant";
import type {
	OwnDevice,
	Placement,
	RunActionRequest,
	RunCommandInput,
	StartRunInput,
} from "./contract";
import type { SpaceFlows } from "./flows";
import type { Branches } from "./git";
import type { NodeMemory } from "./memory";
import type { Project } from "./projects";
import type {
	AnsweredGate,
	OpenGate,
	ProjectRuns,
	RunDetail,
	RunPage,
	RunStreamItem,
	RunSummary,
	StepDetail,
	StepTranscript,
} from "./read";
import type { RunFile } from "./run-folders";
import type { RunAgainPreview, RunFiles } from "./runs";
import type { ScheduleList, SchedulePause } from "./schedules";
import type { KeptValue } from "./variables";

export interface SpaceEngine {
	listProjects(): Promise<Project[]>;
	projectRuns(read?: {
		now: number;
		timeZone: string;
	}): Promise<Map<string, ProjectRuns>>;
	addProject(input: { repoPath: string; name?: string }): Promise<Project>;
	addProjectWithoutFolder(input: { name: string }): Promise<Project>;
	useProjectFolder(projectId: string, repoPath: string): Promise<Project>;
	setUsage(enabled: boolean): Promise<void>;
	removeProject(projectId: string): Promise<void>;
	renameProject(projectId: string, name: string): Promise<Project>;
	moveProject(projectId: string, toSpaceId: string): Promise<void>;

	listPlacements(projectId: string): Promise<Placement[]>;
	listDevices(projectId: string, ownOnly?: boolean): Promise<OwnDevice[]>;

	listBranches(projectId: string): Promise<Branches>;

	readonly flows: SpaceFlows;
	listKeptValues(projectId: string, flowName: string): Promise<KeptValue[]>;
	resetKeptValue(
		projectId: string,
		flowName: string,
		name: string,
	): Promise<void>;
	listNodeMemory(projectId: string, flowName: string): Promise<NodeMemory[]>;
	forgetNodeMemory(
		projectId: string,
		flowName: string,
		node: string,
		scope?: string,
	): Promise<void>;
	listGates(): Promise<OpenGate[]>;

	listAnsweredGates(since: number): Promise<AnsweredGate[]>;

	listSchedules(projectId: string): Promise<ScheduleList>;
	readSchedules(projectId: string): Promise<Schedule[]>;
	pauseScheduleTonight(
		projectId: string,
		scheduleId: string,
	): Promise<SchedulePause>;
	resumeScheduleTonight(
		projectId: string,
		scheduleId: string,
	): Promise<SchedulePause>;
	runScheduleNow(projectId: string, scheduleId: string): Promise<RunSummary>;
	saveSchedules(
		projectId: string,
		schedules: readonly Schedule[],
		timeZone?: string,
	): Promise<ScheduleIssue[]>;
	previewCron(input: {
		cron: string;
		count?: number | undefined;
		timeZone?: string | undefined;
	}): Promise<{
		error: string | null;
		description: string | null;
		times: number[];
	}>;
	listRuns(input?: { projectId?: string } & RunPage): Promise<RunSummary[]>;
	listAnswerCosts(since?: number): Promise<AnswerCost[]>;
	getRun(runId: string): Promise<RunDetail>;
	getStep(runId: string, stepId: string): Promise<StepDetail>;
	stepTranscript(
		runId: string,
		stepId: string,
		signal: AbortSignal,
	): Promise<StepTranscript>;
	serviceLog(
		runId: string,
		service: { nodeId: string; scopeKey: string },
	): Promise<string | null>;
	listArtifacts(runId: string): Promise<Artifact[]>;
	artifactFile(
		runId: string,
		artifactId: string,
	): Promise<{ artifact: Artifact; path: string } | null>;
	listRunFiles(runId: string): Promise<RunFiles>;
	runFile(
		runId: string,
		path: string,
	): Promise<{ file: RunFile; path: string } | null>;

	startRun(input: StartRunInput): Promise<RunSummary>;
	startRunAgain(runId: string): Promise<RunSummary>;
	previewRunAgain(runId: string): Promise<RunAgainPreview>;

	act(runId: string, action: RunActionRequest | RunCommandInput): Promise<void>;
	listMoveTargets(runId: string): Promise<OwnDevice[]>;

	watchRun(
		runId: string,
		options: { signal: AbortSignal; afterSeq?: number },
	): AsyncIterable<RunStreamItem>;
}
