import type { AgentHarnessName } from "@nightshift/agents/types";
import type { ItemState, JsonValue, NodeOutputs } from "@nightshift/flows";
import {
	addCost,
	type CostTally,
	type DerivedStep,
	type GateDeadline,
	type InputValues,
	NO_COST,
	type OpenGateFact,
	type RunRow,
	type RunState,
	type RunTrigger,
	type Scope,
	scopeKey,
	sessionCost,
	visitKey,
} from "../log";
import type { RunStatus } from "../run-status";
import type { RunLease, RunService, ScopeTraversals } from "./views";

export function deriveSteps(run: RunState): DerivedStep[] {
	return [...run.steps.values()];
}

export function isOpenStatus(status: RunStatus): boolean {
	return status === "running" || status === "waiting" || status === "sleeping";
}

export function deriveServices(run: RunState): RunService[] {
	const running = run.end === null;
	const holds = running ? run.holds : run.endedHolding;
	return holds.flatMap((hold) =>
		hold.kind === "service"
			? [
					{
						nodeId: hold.nodeId,
						scopeKey: scopeKey(hold.scope),
						state: running ? "running" : "stopped",
						section: hold.section?.id ?? null,
						since: hold.at,
						deviceId: hold.deviceId,
						command: hold.spec.start,
					} satisfies RunService,
				]
			: [],
	);
}

export function deriveLeases(run: RunState): RunLease[] {
	const held: RunLease[] = run.holds.flatMap((hold) =>
		hold.kind === "lease"
			? [
					{
						name: hold.name,
						state: "held",
						nodeId: hold.nodeId,
						section: hold.section?.id ?? null,
						since: hold.at,
						holder: null,
					},
				]
			: [],
	);
	const { sleep } = run;
	const wait = run.waits.at(-1);
	const lease = wait?.payload.lease;
	const step = sleep ? run.steps.get(sleep.stepId) : undefined;
	if (sleep?.reason !== "lease" || !lease || !step) return held;
	return [
		...held,
		{
			name: lease.name,
			state: "waiting",
			nodeId: step.nodeId,
			section: null,
			since: wait?.payload.since ?? step.startedAt,
			holder:
				lease.holder === null
					? null
					: { runId: lease.holder, title: lease.holderTitle ?? "" },
		},
	];
}

export type RunWorktree = Pick<RunRow, "worktreePath" | "branch" | "baseRef">;

export function runWorktree(row: RunWorktree, run: RunState): RunWorktree {
	return run.worktree
		? { ...run.worktree }
		: {
				worktreePath: row.worktreePath,
				branch: row.branch,
				baseRef: row.baseRef,
			};
}

export function awaitsWorktree(row: RunWorktree, run: RunState): boolean {
	if (run.runFolder) return run.worktree === null && row.worktreePath === "";
	return runWorktree(row, run).branch === "";
}

export function deriveWorktrees(
	run: RunState,
	row: { deviceId: string | null; walkerId: string; worktreePath: string },
): { holder: string; paths: Map<string, string> } {
	let holder = row.deviceId ?? row.walkerId;
	const paths = new Map<string, string>();
	if (row.worktreePath !== "") paths.set(holder, row.worktreePath);
	for (const move of run.moves) {
		if (move.kind === "handed-off") holder = move.payload.to;
		paths.set(holder, move.payload.worktreePath);
	}
	return { holder, paths };
}

export function deriveInputs(run: RunState): InputValues {
	const started = run.started?.payload;
	return started?.inputs ?? started?.params ?? {};
}

export function deriveTrigger(run: RunState): RunTrigger {
	return run.started?.payload.trigger ?? { kind: "manual" };
}

export function deriveTraversals(
	run: RunState,
	key = "",
): Record<string, number> {
	const counts: Record<string, number> = {};
	for (const e of run.edges.get(key)?.taken ?? []) {
		counts[e.payload.edgeId] = (counts[e.payload.edgeId] ?? 0) + 1;
	}
	return counts;
}

export function deriveCalledTraversals(run: RunState): ScopeTraversals[] {
	const scopes: ScopeTraversals[] = [];
	for (const [key, { scope }] of run.edges) {
		if (scope) scopes.push({ scope, traversals: deriveTraversals(run, key) });
	}
	return scopes;
}

export function deriveBudgetSpend(run: RunState): CostTally {
	let total = NO_COST;
	for (const session of run.sessions.values()) {
		if (session.startSeq > run.budgetFrom) {
			total = addCost(total, sessionCost(session));
		}
	}
	for (const step of run.steps.values()) {
		for (const { end } of step.openings) {
			if (end && end.seq > run.budgetFrom) total = addCost(total, end.cost);
		}
	}
	return total;
}

export function firstDeadline(
	run: RunState,
): (OpenGateFact & { deadline: GateDeadline }) | null {
	let first: (OpenGateFact & { deadline: GateDeadline }) | null = null;
	for (const gate of run.gates) {
		const { deadline } = gate;
		if (deadline && (!first || deadline.at < first.deadline.at)) {
			first = { ...gate, deadline };
		}
	}
	return first;
}

export function parkedSteps(run: RunState): DerivedStep[] {
	const ids = [
		...run.gates.map((gate) => gate.stepId),
		...run.waits.flatMap((wait) => wait.stepId ?? []),
	];
	const parked = new Map<string, DerivedStep>();
	for (const id of ids) {
		for (const step of withEnclosing(run, id)) parked.set(step.id, step);
	}
	return [...parked.values()];
}

export type StepClock = {
	step: DerivedStep;
	timeoutMs: number | null;
	idleMs: number | null;
	since: number;
};

export function deriveStepClocks(run: RunState): StepClock[] {
	if (!run.latest || run.end) return [];
	const parked = new Set(parkedSteps(run).map((s) => s.id));
	const clocks: StepClock[] = [];
	for (const step of run.steps.values()) {
		if (step.endedAt !== null || parked.has(step.id)) continue;
		const { timeoutMs, idleMs, since } = step.clock;
		if (timeoutMs === null && idleMs === null) continue;
		clocks.push({ step, timeoutMs, idleMs, since });
	}
	return clocks;
}

export function itemStates(step: DerivedStep): Record<string, ItemState> {
	const states: Record<string, ItemState> = {};
	for (const item of step.items) states[item.facts.id] = item.state;
	return states;
}

export function deriveNodeOutputs(run: RunState, key = ""): NodeOutputs {
	return { ...run.nodeOutputs.get(key) };
}

export function deriveVariables(
	run: RunState,
	key = "",
): Record<string, JsonValue> {
	return { ...run.variables.get(key) };
}

export function countVisits(run: RunState, nodeId: string, key = ""): number {
	return run.visits.get(visitKey(nodeId, key)) ?? 0;
}

export function lastHarnessSessionOfNode(
	run: RunState,
	nodeId: string,
	key = "",
): string | null {
	let last: { startSeq: number; id: string } | null = null;
	for (const step of run.steps.values()) {
		if (step.nodeId !== nodeId || scopeKey(step.scope) !== key) continue;
		for (const s of step.sessions) {
			if (s.harnessSessionId && (!last || s.startSeq > last.startSeq)) {
				last = { startSeq: s.startSeq, id: s.harnessSessionId };
			}
		}
	}
	return last?.id ?? null;
}

export function lastHarnessSession(run: RunState): {
	harness: AgentHarnessName;
	harnessSessionId: string;
	stepId: string | null;
} | null {
	let found: {
		harness: AgentHarnessName;
		harnessSessionId: string;
		stepId: string | null;
	} | null = null;
	for (const s of run.sessions.values()) {
		if (s.harnessSessionId) {
			found = {
				harness: s.harness,
				harnessSessionId: s.harnessSessionId,
				stepId: s.stepId,
			};
		}
	}
	return found;
}

export function sumCost(run: RunState): CostTally {
	let total = NO_COST;
	for (const step of run.steps.values()) total = addCost(total, step.cost);
	for (const session of run.sessions.values()) {
		if (session.stepId && run.steps.has(session.stepId)) continue;
		total = addCost(total, sessionCost(session));
	}
	return total;
}

export function calledCosts(
	steps: readonly DerivedStep[],
	key: (scope: Scope) => string,
): Map<string, CostTally> {
	const byId = new Map(steps.map((step) => [step.id, step]));
	const cost = new Map<string, CostTally>();
	for (const step of steps) {
		for (let scope = step.scope; scope; ) {
			const at = key(scope);
			cost.set(at, addCost(cost.get(at) ?? NO_COST, step.cost));
			scope = byId.get(scope.parentStepId)?.scope ?? null;
		}
	}
	return cost;
}

export function withEnclosing(run: RunState, stepId: string): DerivedStep[] {
	const chain: DerivedStep[] = [];
	for (
		let step = run.steps.get(stepId);
		step && !chain.includes(step);
		step = step.scope ? run.steps.get(step.scope.parentStepId) : undefined
	) {
		chain.push(step);
	}
	return chain;
}
