import type { Access } from "./access";
import type { ArtifactStore } from "./artifacts";
import type { AnswerCost } from "./assistant";
import type { Actor } from "./contract";
import type { FlowEditing, SpaceFlows } from "./flows";
import type { Gates } from "./gates";
import { type RunLog, scopeKey } from "./log";
import type { WithPaths } from "./peers";
import type { Catalog } from "./projects";
import type { RunStreamItem } from "./read";
import type { Actions, Cleanup, Move, Start, Views } from "./runs";
import type { Schedules } from "./schedules";
import { readServiceLog } from "./services";
import type { SpaceEngine } from "./space-engine";
import type { SpaceMove } from "./space-move";
import type { Spaces } from "./spaces";

export type SpacesDeps = {
	ready: Promise<unknown>;
	signal: AbortSignal;
	log: RunLog;

	catalog: Catalog;
	spaces: Pick<Spaces, "setSpaceUsage">;
	flows(spaceId: string, actor: Actor): SpaceFlows;
	editing: Pick<
		FlowEditing,
		"listKeptValues" | "resetKeptValue" | "listNodeMemory" | "forgetNodeMemory"
	>;
	answerCosts(
		actor: Actor,
		request: { spaceId: string; since?: number },
	): Promise<AnswerCost[]>;
	moveProject: SpaceMove["moveProject"];

	openRun: Access["openRun"];
	runFiles: Pick<Cleanup, "listRunFiles" | "readRunFile">;
	artifacts: Pick<ArtifactStore, "list" | "file">;
	pathsFor(
		spaceId: string,
		actor: Actor,
	): Promise<<T extends WithPaths>(summary: T) => Promise<T>>;

	views: Views;

	start: Pick<
		Start,
		| "startRun"
		| "startRunAgain"
		| "previewRunAgain"
		| "listPlacements"
		| "listDevices"
	>;

	actions: { act: Actions["actOnRun"] };
	moveTargets: Move["listMoveTargets"];
	gates: Pick<Gates, "listOpenGates" | "listAnsweredGates">;

	schedules: Pick<
		Schedules,
		| "list"
		| "read"
		| "save"
		| "pauseTonight"
		| "resumeTonight"
		| "runNow"
		| "previewCron"
	>;
};

export function createSpaces(deps: SpacesDeps) {
	const { ready, catalog, actions, views } = deps;

	async function* watch(
		actor: Parameters<Views["watchRun"]>[0],
		request: Parameters<Views["watchRun"]>[1],
	): AsyncGenerator<RunStreamItem> {
		await ready;
		yield* await views.watchRun(actor, request);
	}

	return function space(spaceId: string, actor: Actor): SpaceEngine {
		const open = (runId: string) => deps.openRun(actor, { runId, spaceId });

		return {
			async listProjects() {
				await ready;
				return catalog.listProjects(actor, { spaceId });
			},

			async addProject(input) {
				await ready;
				return catalog.addProject(actor, { ...input, spaceId });
			},

			async addProjectWithoutFolder(input) {
				await ready;
				return catalog.addProjectWithoutFolder(actor, { ...input, spaceId });
			},

			async useProjectFolder(projectId, repoPath) {
				await ready;
				return catalog.useProjectFolder(actor, {
					spaceId,
					projectId,
					repoPath,
				});
			},

			async setUsage(enabled) {
				await ready;
				await deps.spaces.setSpaceUsage(actor, { spaceId, enabled });
			},

			async renameProject(projectId, name) {
				await ready;
				return catalog.renameProject(actor, { spaceId, projectId, name });
			},

			async moveProject(projectId, toSpaceId) {
				await ready;
				await deps.moveProject(actor, { spaceId, projectId, toSpaceId });
			},

			async removeProject(projectId) {
				await ready;
				await catalog.removeProject(actor, { spaceId, projectId });
			},

			async listBranches(projectId) {
				await ready;
				return catalog.listBranches(actor, { spaceId, projectId });
			},

			listKeptValues: (projectId, flowName) =>
				deps.editing.listKeptValues(actor, { spaceId, projectId, flowName }),

			resetKeptValue: (projectId, flowName, name) =>
				deps.editing.resetKeptValue(actor, {
					spaceId,
					projectId,
					flowName,
					name,
				}),

			listNodeMemory: (projectId, flowName) =>
				deps.editing.listNodeMemory(actor, { spaceId, projectId, flowName }),

			forgetNodeMemory: (projectId, flowName, node, scope) =>
				deps.editing.forgetNodeMemory(actor, {
					spaceId,
					projectId,
					flowName,
					node,
					...(scope !== undefined ? { scope } : {}),
				}),

			flows: deps.flows(spaceId, actor),

			async listAnswerCosts(since) {
				await ready;
				return deps.answerCosts(actor, { spaceId, since });
			},

			async projectRuns(read) {
				await ready;
				return views.listProjectRuns(actor, {
					spaceId,
					...(read !== undefined ? { read } : {}),
				});
			},

			async listRuns(input) {
				await ready;
				return views.listRuns(actor, { ...input, spaceId });
			},

			async getRun(runId) {
				await ready;
				return views.readRun(actor, { runId, spaceId });
			},

			async getStep(runId, stepId) {
				await ready;
				return views.readStep(actor, { runId, spaceId, stepId });
			},

			async stepTranscript(runId, stepId, signal) {
				await ready;
				return views.readStepTranscript(actor, {
					runId,
					spaceId,
					stepId,
					signal: AbortSignal.any([signal, deps.signal]),
				});
			},

			watchRun(runId, { signal: watching, afterSeq }) {
				return watch(actor, {
					runId,
					spaceId,
					afterSeq: afterSeq ?? 0,
					signal: AbortSignal.any([watching, deps.signal]),
				});
			},

			async serviceLog(runId, service) {
				await ready;
				if (!(await open(runId)).walkedHere) return null;
				const state = await deps.log.state(runId);
				const hold = [...state.holds, ...state.endedHolding].find(
					(held) =>
						held.kind === "service" &&
						held.nodeId === service.nodeId &&
						scopeKey(held.scope) === service.scopeKey,
				);
				return hold?.kind === "service" ? readServiceLog(hold.logPath) : null;
			},

			async listArtifacts(runId) {
				await ready;
				await open(runId);
				return deps.artifacts.list(runId);
			},

			async artifactFile(runId, artifactId) {
				await ready;
				await open(runId);
				return deps.artifacts.file(runId, artifactId);
			},

			async listRunFiles(runId) {
				await ready;
				return deps.runFiles.listRunFiles(actor, { runId, spaceId });
			},

			async runFile(runId, path) {
				await ready;
				return deps.runFiles.readRunFile(actor, { runId, spaceId, path });
			},

			async listDevices(projectId, ownOnly) {
				await ready;
				return deps.start.listDevices(actor, {
					spaceId,
					projectId,
					...(ownOnly !== undefined ? { ownOnly } : {}),
				});
			},

			async listPlacements(projectId) {
				await ready;
				return deps.start.listPlacements(actor, {
					spaceId,
					projectId,
				});
			},

			async startRun(input) {
				await ready;
				const shown = await deps.pathsFor(spaceId, actor);
				return shown(
					await deps.start.startRun(actor, {
						...input,
						spaceId,
					}),
				);
			},

			async startRunAgain(runId) {
				await ready;
				const shown = await deps.pathsFor(spaceId, actor);
				return shown(await deps.start.startRunAgain(actor, { spaceId, runId }));
			},

			async previewRunAgain(runId) {
				await ready;
				return deps.start.previewRunAgain(actor, { spaceId, runId });
			},

			async act(runId, request) {
				await ready;
				await actions.act(actor, {
					spaceId,
					runId,
					action: request,
				});
			},

			async listMoveTargets(runId) {
				await ready;
				return deps.moveTargets(actor, { spaceId, runId });
			},

			async listGates() {
				await ready;
				return deps.gates.listOpenGates(actor, { spaceId });
			},

			async listAnsweredGates(since) {
				await ready;
				return deps.gates.listAnsweredGates(actor, {
					spaceId,
					since,
				});
			},

			async listSchedules(projectId) {
				await ready;
				return deps.schedules.list(actor, { spaceId, projectId });
			},

			async readSchedules(projectId) {
				await ready;
				return deps.schedules.read(actor, { spaceId, projectId });
			},

			async pauseScheduleTonight(projectId, scheduleId) {
				await ready;
				return deps.schedules.pauseTonight(actor, {
					spaceId,
					projectId,
					scheduleId,
				});
			},

			async resumeScheduleTonight(projectId, scheduleId) {
				await ready;
				return deps.schedules.resumeTonight(actor, {
					spaceId,
					projectId,
					scheduleId,
				});
			},

			async runScheduleNow(projectId, scheduleId) {
				await ready;
				return deps.schedules.runNow(actor, {
					spaceId,
					projectId,
					scheduleId,
				});
			},

			async saveSchedules(projectId, schedules, timeZone) {
				await ready;
				return deps.schedules.save(actor, {
					spaceId,
					projectId,
					schedules,
					...(timeZone !== undefined ? { timeZone } : {}),
				});
			},

			previewCron: (input) => deps.schedules.previewCron(input),
		};
	};
}
