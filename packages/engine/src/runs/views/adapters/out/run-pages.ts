import { shellQuote } from "@nightshift/agents/harness-facts";
import type { AgentHarness, AgentHarnessName } from "@nightshift/agents/types";
import { Refusal } from "@nightshift/refusal";
import { instant, lastDays } from "@nightshift/time";
import { stepSources } from "../../../../knowledge";
import {
	type DerivedStep,
	type RunRow,
	type RunState,
	sessionCost,
} from "../../../../log";
import {
	type AnsweredGate,
	costFields,
	DAY_RANGES,
	deriveCalledTraversals,
	deriveLeases,
	deriveServices,
	deriveSteps,
	deriveTraversals,
	inboxOrder,
	type ListedFacts,
	lastHarnessSession,
	type OpenGate,
	type PendingCommand,
	type ProjectRuns,
	parseCalledFlows,
	type RunDetail,
	type RunWalker,
	type runFacts,
	type StepDetail,
	shownRunFlow,
	stepMetrics,
	toSummary,
	waitingSession,
} from "../../../../read";
import type { RunStatus } from "../../../../run-status";
import type { RunViews } from "../../application/ports";

export type RunFacts = ReturnType<typeof runFacts>;

type RunDevice = RunWalker;

const STEP_NOT_FOUND = "Night Shift cannot find this step of the run.";

export type HarnessOf = (
	name: AgentHarnessName,
) => Pick<AgentHarness, "takeOverCommand"> | undefined;

export type DeviceNamer = (id: string) => RunDevice;

export type OpenGateOfRun = NonNullable<RunState["gate"]>;

export function takeOverCommand(
	worktreePath: string,
	last:
		| { harness: AgentHarnessName; harnessSessionId: string }
		| null
		| undefined,
	harnessOf: HarnessOf,
): string | null {
	const command = last
		? harnessOf(last.harness)?.takeOverCommand(last.harnessSessionId)
		: null;
	if (!command) return null;
	return `cd ${shellQuote(worktreePath)} && ${command}`;
}

export function knownStatus(run: RunState): RunStatus | null {
	return run.lastSeq === Number.NEGATIVE_INFINITY ? null : run.status;
}

export const openGate = (run: RunState) => run.gate;

function runResumes(run: RunState): RunDetail["resumes"] {
	return run.resumes.map((e) => ({
		at: e.at,
		by: e.payload.by ?? "person",
		nodeId: e.payload.nodeId,
		reason: e.payload.reason ?? null,
		action: e.payload.action ?? "resume",
	}));
}

function personNote(
	step: DerivedStep,
	wait: DerivedStep["gateWaits"][number],
): string | null {
	if (wait.answeredBy !== "person") return null;
	const note = step.openings[wait.opening]?.end?.payload.outputs.note;
	return typeof note === "string" && note.trim() !== "" ? note : null;
}

const unnamed = (id: string): RunDevice => ({
	id,
	name: null,
	thisDevice: false,
});

export const walkerOf = (
	walkers: Map<string, RunWalker>,
	id: string,
): RunWalker => walkers.get(id) ?? { id, name: null, thisDevice: false };

export function toStepSummary(
	derived: DerivedStep,
	deviceOf?: DeviceNamer,
): RunDetail["steps"][number] {
	return {
		id: derived.id,
		nodeId: derived.nodeId,
		nodeType: derived.nodeType,
		visit: derived.visit,
		startedAt: derived.startedAt,
		endedAt: derived.endedAt,
		outcome: derived.outcome,
		outputs: derived.outputs,
		error: derived.error,
		scope: derived.scope,
		items: derived.items.map((item) => ({
			id: item.facts.id,
			title: item.facts.title,
			url: item.facts.url,
			state: item.state,
			branch: item.branch,
			baseBranch: item.baseBranch,
			startedAt: item.startedAt,
			endedAt: item.endedAt,
			reason: item.reason,
		})),
		sessions: derived.sessions.map((s) => ({
			id: s.id,
			harnessSessionId: s.harnessSessionId,
			createdAt: s.startedAt,
			outcome: s.ending?.outcome ?? null,
			error: s.ending?.error ?? null,
			costUsd: s.ending?.costUsd ?? s.spent?.costUsd ?? null,
			costEstimated: sessionCost(s).estimated,
		})),
		...costFields(derived.cost),
		device: deviceOf?.(derived.deviceId) ?? {
			id: derived.deviceId,
			name: null,
			thisDevice: false,
		},
		gate: derived.gate
			? {
					question: derived.gate.question,
					choices: derived.gate.choices,
					openedAt: derived.gate.openedAt,
					deadline: derived.gate.deadline,
					...(derived.gate.form ? { form: derived.gate.form } : {}),
					...(derived.gate.queued ? { answerQueued: true as const } : {}),
				}
			: null,
		sleeps: derived.sleeps.map(({ from, to }) => ({ from, to })),
		metrics: stepMetrics(derived),
		sources: stepSources(derived.knowledge),
		...(derived.test ? { test: derived.test } : {}),
		...(derived.pinnedFrom ? { pinnedFrom: derived.pinnedFrom } : {}),
		...(derived.keptFrom ? { keptFrom: derived.keptFrom } : {}),
		...handOffOf(derived),
	};
}

function handOffOf(derived: DerivedStep) {
	const failed = derived.openings.at(-1)?.end?.payload.handOffFailed;
	return failed ? { handOffFailed: failed } : {};
}

export function toStepDetail(
	derived: DerivedStep,
	deviceOf?: DeviceNamer,
): StepDetail {
	const summary = toStepSummary(derived, deviceOf);
	return {
		...summary,
		sessions: summary.sessions.map((session, i) => ({
			...session,
			prompt: derived.sessions[i]?.prompt ?? "",
		})),
		items: summary.items.map((item, i) => ({
			...item,
			value: derived.items[i]?.facts.value ?? null,
		})),
	};
}

export function stepOf(steps: readonly DerivedStep[], stepId: string) {
	const step = steps.find((s) => s.id === stepId);
	if (!step) throw new Refusal("not-found", STEP_NOT_FOUND);
	return step;
}

export function toRunDetail(
	row: RunRow,
	run: RunState,
	facts: ListedFacts,
	harnessOf: HarnessOf,
	names: ReadonlyMap<string, string>,
	walker: RunWalker,
	commands: PendingCommand[] = [],
	deviceOf?: DeviceNamer,
): RunDetail {
	const device = deviceOf?.(row.deviceId) ?? walker;
	const last =
		walker.thisDevice && device.thisDevice ? lastHarnessSession(run) : null;
	const summary = toSummary(row, facts, names, walker, device);
	return {
		...summary,
		...shownRunFlow(row),
		calledFlows: parseCalledFlows(row),
		flowRevision: row.flowRevision,
		steps: deriveSteps(run).map((step) => toStepSummary(step, deviceOf)),
		traversals: deriveTraversals(run),
		calledTraversals: deriveCalledTraversals(run),
		takeOverCommand: takeOverCommand(summary.worktreePath, last, harnessOf),
		resumes: runResumes(run),
		resumeStepId: waitingSession(run)?.id ?? null,
		commands,
		variables: [...run.variableChanges],
		leases: deriveLeases(run),
		services: deriveServices(run),
		handOffs: handOffsOf(run).map((e) => ({
			at: e.at,
			stepId: e.stepId,
			from: deviceOf?.(e.payload.from) ?? unnamed(e.payload.from),
			to: deviceOf?.(e.payload.to) ?? unnamed(e.payload.to),
			commit: e.payload.commit,
		})),
	};
}

export function handOffsOf(run: RunState) {
	return run.moves.flatMap((move) =>
		move.kind === "handed-off" ? [move] : [],
	);
}

export function devicesOfRun(row: RunRow, state: RunState) {
	return [
		row.walkerId,
		row.deviceId,
		...deriveSteps(state).map((s) => s.deviceId),
		...handOffsOf(state).flatMap((e) => [e.payload.from, e.payload.to]),
	];
}

export function runHereOf(
	runId: string,
	row: Pick<RunRow, "walkerId" | "deviceId">,
	facts: RunFacts,
	self: string,
	deviceId: string,
): NonNullable<Awaited<ReturnType<RunViews["runHere"]>>> {
	const here = (id: string) => id === self || id === deviceId;
	return {
		id: runId,
		status: facts.status,
		wakeAt: facts.wakeAt,
		waitReason: facts.waitReason,
		walkedHere: here(row.walkerId),
		stepsHere: here(row.deviceId),
	};
}

export type ProjectRunsRead = { now: number; timeZone: string };

type CountedRun = {
	id: string;
	projectId: string;
	createdAt: Date;
	status: RunStatus;
	wakeAt: number | null;
	test: boolean | null;
};

export function latestOfProjects(
	rows: readonly Pick<CountedRun, "id" | "projectId">[],
): string[] {
	const latest = new Map<string, string>();
	for (const row of rows) {
		if (!latest.has(row.projectId)) latest.set(row.projectId, row.id);
	}
	return [...latest.values()];
}

export function countProjectRuns(
	rows: readonly CountedRun[],
	titles: ReadonlyMap<string, string>,
	read: ProjectRunsRead,
): Map<string, ProjectRuns> {
	const ranges = DAY_RANGES.map((days) => ({
		days,
		first: lastDays(days, read.now, read.timeZone)[0] ?? read.now,
	}));
	const counts = new Map<string, ProjectRuns>();
	for (const row of rows) {
		let counted = counts.get(row.projectId);
		if (!counted) {
			counted = {
				total: 0,
				statuses: {},
				last: {
					id: row.id,
					title: titles.get(row.id) ?? "",
					createdAt: instant(row.createdAt),
				},
				nextWakeAt: null,
				ranges: ranges.map(({ days }) => ({
					range: days,
					total: 0,
					statuses: {},
				})),
			};
			counts.set(row.projectId, counted);
		}
		const { status } = row;
		counted.total += 1;
		counted.statuses[status] = (counted.statuses[status] ?? 0) + 1;
		const createdAt = instant(row.createdAt);
		if (row.test) {
			const tests = counted.tests ?? {};
			tests[status] = (tests[status] ?? 0) + 1;
			counted.tests = tests;
		} else {
			ranges.forEach(({ first }, index) => {
				const range = counted.ranges?.[index];
				if (!range || createdAt < first) return;
				range.total += 1;
				range.statuses[status] = (range.statuses[status] ?? 0) + 1;
			});
		}
		if (
			row.wakeAt !== null &&
			(counted.nextWakeAt === null || row.wakeAt < counted.nextWakeAt)
		) {
			counted.nextWakeAt = row.wakeAt;
		}
	}
	return counts;
}

export type RunOfProject = {
	run: Pick<
		RunRow,
		"id" | "spaceId" | "projectId" | "flowName" | "title" | "walkerId"
	>;
	projectName: string;
};

export function openGatesOf(
	rows: readonly RunOfProject[],
	open: ReadonlyMap<string, OpenGateOfRun | null>,
	walkers: Map<string, RunWalker>,
	pending: ReadonlyMap<string, PendingCommand[]>,
): OpenGate[] {
	const gates: OpenGate[] = [];
	for (const { run: row, projectName } of rows) {
		const gate = open.get(row.id);
		if (!gate) continue;
		const walker = walkerOf(walkers, row.walkerId);
		const answerPending =
			gate.answerQueued ||
			(pending.get(row.id) ?? []).some((c) => c.kind === "gate.resolve");
		gates.push({
			spaceId: row.spaceId,
			runId: row.id,
			runTitle: row.title,
			flowName: row.flowName,
			projectId: row.projectId,
			projectName,
			stepId: gate.stepId,
			nodeId: gate.nodeId,
			question: gate.question,
			choices: gate.choices,
			urgency: gate.urgency,
			brief: gate.brief,
			lockScreen: gate.lockScreen,
			openedAt: gate.openedAt,
			deadline: gate.deadline,
			form: gate.form,
			walker,
			answerPending,
			answerDropped: gate.answerDropped,
			branchesWork: gate.branchesWork,
		});
	}
	return inboxOrder(gates);
}

type RunAnswer = Pick<
	AnsweredGate,
	| "stepId"
	| "nodeId"
	| "question"
	| "choices"
	| "urgency"
	| "brief"
	| "openedAt"
	| "closedAt"
	| "answeredBy"
	| "answer"
	| "note"
>;

export type RunAnswers = { run: AnsweredGate["run"]; answers: RunAnswer[] };

export function runAnswers(state: RunState): RunAnswers {
	const answers: RunAnswer[] = [];
	for (const step of deriveSteps(state)) {
		for (const wait of step.gateWaits) {
			if (wait.to === null) continue;
			answers.push({
				stepId: step.id,
				nodeId: step.nodeId,
				question: wait.question,
				choices: wait.choices,
				urgency: wait.urgency,
				brief: wait.brief,
				openedAt: wait.from,
				closedAt: wait.to,
				answeredBy: wait.answeredBy,
				answer: wait.answer,
				note: personNote(step, wait),
			});
		}
	}
	return {
		run: { status: state.status, result: state.end?.result ?? null },
		answers,
	};
}

export function answeredGatesOf(
	rows: readonly RunOfProject[],
	derived: ReadonlyMap<string, RunAnswers>,
	since: number,
): AnsweredGate[] {
	const gates: AnsweredGate[] = [];
	for (const { run: row, projectName } of rows) {
		const facts = derived.get(row.id);
		if (!facts) continue;
		for (const answer of facts.answers) {
			if (answer.closedAt < since) continue;
			gates.push({
				spaceId: row.spaceId,
				runId: row.id,
				runTitle: row.title,
				flowName: row.flowName,
				projectId: row.projectId,
				projectName,
				stepId: answer.stepId,
				nodeId: answer.nodeId,
				question: answer.question,
				choices: answer.choices,
				urgency: answer.urgency,
				brief: answer.brief,
				openedAt: answer.openedAt,
				closedAt: answer.closedAt,
				answeredBy: answer.answeredBy,
				answer: answer.answer,
				note: answer.note,
				run: facts.run,
			});
		}
	}
	return gates.sort(
		(a, b) =>
			b.closedAt - a.closedAt ||
			a.runId.localeCompare(b.runId) ||
			a.stepId.localeCompare(b.stepId),
	);
}
