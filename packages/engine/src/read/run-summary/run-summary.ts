import {
	FLOW_VERSION,
	type Flow,
	flowSchema,
	readFlow,
} from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";
import { instant } from "@nightshift/time";
import {
	type CostTally,
	type DerivedStep,
	NO_COST,
	type RunRow,
	type RunState,
	type Scope,
	type StepOutcome,
	scopeKey,
	type TestRun,
} from "../../log";
import { isTestRun, type RunStatus } from "../../run-status";
import { calledFlows, type FlowCopies } from "../called-flows";
import { ladderOf, runRungs } from "../ladder";
import { neededYouOf } from "../needed-you";
import { runPerson } from "../people";
import { reportOf } from "../report";
import { deriveScores, runMetrics } from "../run-metrics";
import {
	calledCosts,
	deriveInputs,
	deriveSteps,
	deriveTrigger,
	isOpenStatus,
	sumCost,
} from "../run-views";
import type {
	RunDetail,
	RunDevice,
	RunSummary,
	RunWalker,
	RunWarning,
	SubflowRun,
} from "../views";
import { moveFacts } from "./move-facts";

const NO_FLOW: Flow = flowSchema.parse({
	version: FLOW_VERSION,
	start: "none",
	nodes: [],
	edges: [],
});

const CANNOT_WALK = {
	older:
		"This run is from an older version of Night Shift. Start the flow again.",
	newer:
		"This run is from a newer version of Night Shift. Update Night Shift to continue it.",
	invalid:
		"Night Shift cannot read the flow of this run. Start the flow again.",
} as const;

function jsonOf(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}

export type RunUnread = "older" | "newer" | "invalid";

export function runUnread(
	row: Pick<RunRow, "flow" | "bodyFlows">,
): { why: RunUnread; reason: string } | null {
	const called = Object.values(jsonOf(row.bodyFlows) ?? {});
	for (const json of [jsonOf(row.flow), ...called]) {
		const read = readFlow(json);
		if (read.flow === null) {
			return { why: read.why, reason: CANNOT_WALK[read.why] };
		}
	}
	return null;
}

export function parseRunFlow(row: Pick<RunRow, "flow" | "bodyFlows">): Flow {
	const unread = runUnread(row);
	if (unread) throw new Refusal("invalid", unread.reason);
	return flowSchema.parse(jsonOf(row.flow));
}

export function shownRunFlow(
	row: Pick<RunRow, "flow">,
): Pick<RunDetail, "flow" | "flowUnread"> {
	const read = readFlow(jsonOf(row.flow));
	return read.flow === null
		? { flow: NO_FLOW, flowUnread: read.why }
		: { flow: read.flow };
}

export function parseCalledFlows(
	row: Pick<RunRow, "bodyFlows">,
): Record<string, Flow> {
	const flows: Record<string, Flow> = {};
	for (const [name, json] of Object.entries(jsonOf(row.bodyFlows) ?? {})) {
		const { flow } = readFlow(json);
		if (flow !== null) flows[name] = flow;
	}
	return flows;
}

export const NO_COPIES: FlowCopies = { flow: NO_FLOW, calledFlows: {} };

export function flowCopiesOf(
	row: Pick<RunRow, "flow" | "bodyFlows">,
): FlowCopies {
	return { flow: shownRunFlow(row).flow, calledFlows: parseCalledFlows(row) };
}

export function runFacts(run: RunState) {
	const steps = deriveSteps(run);
	const ladder = ladderOf(steps);
	const { status, end, sleep } = run;
	const open = isOpenStatus(status);
	const cost = sumCost(run);
	const endedAt = end?.at ?? null;
	const report = reportOf(end, steps);
	return {
		status,
		reason: end?.reason ?? null,
		endReason: end?.endReason ?? null,
		result: end?.result ?? null,
		wakeAt: sleep?.until ?? null,
		signal: end
			? null
			: (run.waits.find((wait) => wait.payload.signal !== undefined)?.payload
					.signal ?? null),
		waitReason: sleep?.reason ?? null,
		inputs: deriveInputs(run),
		stopAt: run.stopAt,
		stopAfterStep: open && run.stopAfterStep,
		lastAt: run.lastAt,
		...costFields(cost),
		warnings: runWarnings(run),
		endedAt,
		trigger: deriveTrigger(run),
		...(run.started?.payload.hour ? { hour: run.started.payload.hour } : {}),
		calls: deriveCalls(steps),
		gates: steps
			.flatMap((step) =>
				step.gateWaits.map(({ from, to, answeredBy }) => ({
					openedAt: from,
					closedAt: to,
					answeredBy,
				})),
			)
			.sort((a, b) => a.openedAt - b.openedAt),
		neededYou: neededYouOf(run, ladder.fallbacks),
		...(report ? { report } : {}),
		sleeps: steps
			.flatMap((step) => step.sleeps.map(({ from, to }) => ({ from, to })))
			.sort((a, b) => a.from - b.from),
		worktree: run.worktree,
		...(run.runFolder ? { runFolder: true } : {}),
		...(isTestRun(run) ? { test: testOf(run.test) } : {}),
		...(run.kept
			? {
					keptFrom: {
						runId: run.kept.runId,
						endedAt: run.kept.endedAt,
						steps: Object.keys(run.kept.steps),
					},
				}
			: {}),
		metrics: {
			...runMetrics(
				steps,
				cost,
				run.started?.at ?? null,
				endedAt,
				deriveScores(run),
				run.pullRequest?.url ?? null,
			),
			ladder: runRungs(ladder.landings),
		},
		moves: moveFacts(steps),
	};
}

export type RunFacts = ReturnType<typeof runFacts>;

export function needsFlowCopies(facts: RunFacts): boolean {
	return facts.calls.some((call) => call.flow === null);
}

export function listedFacts(facts: RunFacts, copies: () => FlowCopies) {
	const { calls, ...rest } = facts;
	return { ...rest, subflows: subflowRuns(copies, calls, facts.status) };
}

export type ListedFacts = ReturnType<typeof listedFacts>;

export type SummaryRow = Pick<
	RunRow,
	| "id"
	| "projectId"
	| "startedBy"
	| "flowName"
	| "title"
	| "worktreePath"
	| "branch"
	| "baseRef"
	| "createdAt"
>;

function testOf(test: TestRun): { pinned: string[]; skipped: string[] } {
	return {
		pinned: Object.keys(test.pinned).sort(),
		skipped: Object.keys(test.skipped).sort(),
	};
}

export function costFields(cost: CostTally) {
	return {
		costUsd: cost.usd,
		costEstimated: cost.estimated,
		costMissing: cost.missing,
		costCalls: cost.calls,
	};
}

function runWarnings(run: RunState): RunWarning[] {
	return run.warnings.map((e) => ({
		kind: e.payload.kind,
		message: e.payload.message,
		stepId: e.stepId,
		nodeId: e.stepId ? (run.steps.get(e.stepId)?.nodeId ?? null) : null,
		at: e.at,
	}));
}

export function toSummary(
	row: SummaryRow,
	facts: ListedFacts,
	names: ReadonlyMap<string, string>,
	walker: RunWalker,
	device: RunDevice = walker,
): RunSummary {
	const { waitReason: _, moves: __, worktree, lastAt, ...rest } = facts;
	const where = worktree ?? row;
	return {
		id: row.id,
		projectId: row.projectId,
		walker,
		device,
		startedBy: runPerson(row.startedBy, names),
		flowName: row.flowName,
		title: row.title,
		worktreePath: where.worktreePath,
		branch: where.branch,
		baseRef: where.baseRef,
		...rest,
		createdAt: instant(row.createdAt),
		lastActivityAt: lastAt ?? instant(row.createdAt),
	};
}

type CallFact = {
	id: string;
	nodeId: string;
	scope: Scope | null;
	flow: string | null;
	runs: {
		status: RunStatus | null;
		costUsd: number;
		costEstimated: boolean;
		costMissing: number;
		costCalls: number;
		startedAt: number;
		endedAt: number | null;
	}[];
};

const callStatus: Partial<Record<StepOutcome, RunStatus>> = {
	fail: "failed",
	error: "failed",
	stopped: "stopped",
	interrupted: "interrupted",
};

function deriveCalls(steps: readonly DerivedStep[]): CallFact[] {
	const cost = calledCosts(steps, scopeKey);
	const calls: CallFact[] = [];
	for (const step of steps) {
		if (step.nodeType !== "call") continue;
		const ended =
			step.outcome === null ? null : (callStatus[step.outcome] ?? "finished");
		const once = { parentStepId: step.id, itemId: null };
		const last = step.items.findLast((item) => item.state !== "blocked");
		calls.push({
			id: step.id,
			nodeId: step.nodeId,
			scope: step.scope,
			flow: step.call?.flow ?? null,
			runs: step.call
				? [
						{
							status: ended,
							...costFields(cost.get(scopeKey(once)) ?? NO_COST),
							startedAt: step.startedAt,
							endedAt: step.endedAt,
						},
					]
				: step.items
						.filter((item) => item.state !== "blocked")
						.map((item) => ({
							status:
								item.state === "running"
									? null
									: item.state !== "failed"
										? "finished"
										: item === last &&
												(ended === "stopped" || ended === "interrupted")
											? ended
											: "failed",
							...costFields(
								cost.get(scopeKey({ ...once, itemId: item.facts.id })) ??
									NO_COST,
							),
							startedAt: item.startedAt,
							endedAt: item.endedAt,
						})),
		});
	}
	return calls;
}

function subflowRuns(
	copies: () => FlowCopies,
	calls: readonly CallFact[],
	runStatus: RunStatus,
): SubflowRun[] {
	if (calls.length === 0) return [];
	let parsed: FlowCopies | null = null;
	const { calls: nameOf } = calledFlows(
		calls,
		() => (parsed ??= copies()),
		(call) => call.flow,
	);
	return calls
		.flatMap((call) => {
			const flowName = nameOf(call);
			if (flowName === null) return [];
			return call.runs.map((run) => ({
				flowName,
				...run,
				status: run.status ?? runStatus,
			}));
		})
		.sort((a, b) => a.startedAt - b.startedAt);
}
