import type { Flow } from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";
import type { StartRunInput } from "../../../contract";
import type { Device } from "../../../device";
import type { resolveInputs } from "../../../graph";
import type {
	EnginePayloads,
	KeptSteps,
	RunPlan,
	RunTrigger,
	runDueAt,
} from "../../../log";
import type { Projects } from "../../../projects";
import type { RunSummary } from "../../../read";
import type { StartHolds, wireWalk } from "../../walk";
import type { NewestFlow } from "../domain/kept-steps";
import {
	preparedRun,
	refuseBaseOfRunFolder,
	refuseDevice,
} from "../domain/prepared-run";
import { checkServiceDevices, type Works } from "../domain/service-devices";
import { beforeDeadline, START_TOO_LONG } from "../domain/start-deadline";
import { checkTestRun, refuseTestStart, resolvePins } from "../domain/test-run";
import type { HourFacts, NewRuns, RunPlanner, Starters } from "./ports";

type Walk = ReturnType<typeof wireWalk>;

export type NewRun = {
	id: string;
	spaceId: string;
	projectId: string;
	flowName: string | null;
	flow: Flow;
	calledFlows: Record<string, Flow>;
	flowRevision: string | null;
	calledFlowRevisions: Record<string, string>;
	title: string;
	baseRef: string;
	walkerId: string;
	plan: RunPlan;
	started: EnginePayloads["RunStarted"];
};

export type StartRunHerePorts = {
	projects: Pick<Projects, "find">;
	planner: Pick<RunPlanner, "plan" | "misfit">;
	runs: NewRuns;
	starters: Starters;
	turns: Pick<Walk["turns"], "take">;
	facts: Pick<Walk["facts"], "append" | "walkerId">;
	holds: Pick<StartHolds, "start">;
	hours: HourFacts;
	now(): number;
	newRunId(): string;
	deadlineMs: number;
	rules: {
		works: Works;
		resolveInputs: typeof resolveInputs;
		dueAt: typeof runDueAt;
	};
};

export type StartAgain = {
	given(flow: Flow): StartRunInput["inputs"];
	keep(
		newest: NewestFlow,
	): Promise<{ kept: KeptSteps; baseRef: string | null }>;
};

export type StartRunHere = {
	spaceId: string;
	input: StartRunInput;
	trigger: RunTrigger;
	again?: StartAgain;
};

export const startRunHere =
	(ports: StartRunHerePorts) =>
	async (request: StartRunHere): Promise<RunSummary> => {
		const { projects, planner, runs, starters, turns, facts, rules } = ports;
		const { spaceId, input, trigger, again } = request;
		return ports.holds.start(spaceId, async () => {
			refuseTestStart(input, trigger);
			const runId = ports.newRunId();
			let started: { row: NewRunRow; device: Device } | undefined;
			await turns.take(runId, {
				kind: "start",
				prepare: () =>
					beforeDeadline(ports.deadlineMs, async (deadline) => {
						const project = await projects.find(input.projectId);
						const test = await resolvePins(input.test, project, (pinId) =>
							runs.pinned(pinId),
						);
						const planned = await planner.plan({
							start: input,
							project,
							runId,
							scheduled: trigger.kind === "schedule",
							byPerson: trigger.kind === "manual",
						});
						const startedBy = planned.plan.personId;
						const { device } = planned.run;
						const runFolder = project.folder === false;
						if (test) checkTestRun(planned.flow, test);
						refuseBaseOfRunFolder(input, runFolder);
						for (const group of planned.groups) {
							const misfit =
								group.at.offered || group.at.offline
									? null
									: await planner.misfit(group.nodes, group.at.device);
							refuseDevice(group, misfit, rules.works);
						}
						checkServiceDevices(planned, rules.works);
						const given = again
							? { ...input, inputs: again.given(planned.flow) }
							: input;
						const prepared = preparedRun(given, planned, {
							now: ports.now(),
							runFolder,
							works: rules.works,
							resolve: (declared, given) =>
								rules.resolveInputs(declared, given, {
									what: "The flow",
									jsonText: "strict",
								}),
						});
						const keeps = again
							? await again.keep({
									flow: prepared.flow,
									inputs: prepared.inputs,
								})
							: null;
						if (deadline.aborted) {
							throw new Refusal("unavailable", START_TOO_LONG);
						}
						const walkerId = await facts.walkerId();
						const hour = await ports.hours.at(ports.now());
						const row = await runs.started({
							id: runId,
							spaceId: project.spaceId,
							projectId: project.id,
							flowName: prepared.flowName,
							flow: prepared.flow,
							calledFlows: prepared.calledFlows,
							flowRevision: prepared.flowRevision,
							calledFlowRevisions: prepared.calledFlowRevisions,
							title: prepared.title,
							baseRef: keeps?.baseRef ?? input.baseRef ?? "",
							walkerId,
							plan: planned.plan,
							started: {
								projectId: project.id,
								flowName: prepared.flowName,
								...(prepared.flowRevision !== null
									? { flowRevision: prepared.flowRevision }
									: {}),
								title: prepared.title,
								start: prepared.flow.start,
								stopAt: prepared.stopAt,
								inputs: prepared.inputs,
								trigger,
								startedBy,
								...(runFolder ? { runFolder: true as const } : {}),
								...(test ? { test: test.test } : {}),
								...(keeps ? { kept: keeps.kept } : {}),
								...(hour ? { hour } : {}),
							},
						});
						for (const message of [...planned.notes, ...prepared.notes]) {
							await facts.append({
								type: "RunWarned",
								runId,
								payload: { kind: "device-fallback", message },
							});
						}
						started = { row, device };
						return {
							row,
							inputs: prepared.inputs,
							stopAt: prepared.stopAt,
							dueAt: rules.dueAt(trigger),
						};
					}),
			});
			if (!started) throw new Error("Could not create the run.");
			return starters.summary(started.row, started.device);
		});
	};

type NewRunRow = Awaited<ReturnType<NewRuns["started"]>>;
