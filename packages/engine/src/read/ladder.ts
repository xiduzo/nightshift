import type { CascadeNode, FlowNodeType } from "@nightshift/flows";
import {
	addCost,
	type CostTally,
	type DerivedStep,
	NO_COST,
	type RungBy,
	type Scope,
	type StepOutcome,
	type StepRung,
	scopeKey,
} from "../log";
import { calledCosts } from "./run-views";

export type Ladder = "work" | "choice";

export const RUNGS = [
	"rule",
	"first",
	"later",
	"person",
	"deadline",
	"none",
] as const;
export type Rung = (typeof RUNGS)[number];

export type TryRung = Extract<Rung, "rule" | "first" | "later" | "person">;

export type Landing = {
	ladder: Ladder;
	nodeId: string;
	nodeType: FlowNodeType;
	via: string | null;
	scope: Scope | null;
	stepId: string;
	at: number;
	rung: Rung;
	by: RungBy;
	tier: string | null;
	tries: number;
	cost: CostTally;
	picked: boolean;
	unsure: boolean;
};

export type RunLadder = {
	tries: ReadonlyMap<string, TryRung>;
	landings: Landing[];
	fallbacks: ReadonlySet<string>;
};

export const CASCADE_RUNGS = {
	agent: { ladder: "work", by: "agent" },
	call: { ladder: "work", by: "flow" },
	decision: { ladder: "choice", by: "model" },
	value: { ladder: "work", by: "model" },
} as const satisfies Record<
	CascadeNode["type"],
	{ ladder: Ladder; by: RungBy }
>;

function onLadder(type: FlowNodeType): type is CascadeNode["type"] {
	return Object.hasOwn(CASCADE_RUNGS, type);
}

type ClimbStep = { step: DerivedStep; rung: StepRung };

type Climb = { steps: ClimbStep[]; firstLabel: string | null };

export function ladderOf(steps: readonly DerivedStep[]): RunLadder {
	const ordered = [...steps].sort((a, b) => firstSeq(a) - firstSeq(b));
	const byId = new Map(steps.map((step) => [step.id, step]));
	const inside = calledCosts(steps, (scope) => scope.parentStepId);
	const later = laterSteps(ordered);
	const open = new Map<string, Climb>();
	const tries = new Map<string, TryRung>();
	const fallbacks = new Set<string>();
	const landings: Landing[] = [];
	for (const step of ordered) {
		if (!onLadder(step.nodeType)) continue;
		const { ladder } = CASCADE_RUNGS[step.nodeType];
		if (ladder === "work" && inCascadeTry(step, byId)) continue;
		const key = climbKey(step);
		const climb = open.get(key) ?? { steps: [], firstLabel: null };
		const rung = step.rung ?? olderRung(step, climb, later.get(step.id));
		if (rung === null || plainSubflow(step, rung)) continue;
		const label = tierOf(step);
		if (rung.by !== "person" && label !== null) climb.firstLabel ??= label;
		if (
			rung.by === "person" &&
			climb.steps.some((before) => before.rung.by !== "person")
		) {
			fallbacks.add(step.id);
		}
		climb.steps.push({ step, rung });
		tries.set(step.id, tryRung(rung));
		if (!lands(step.outcome, rung)) {
			open.set(key, climb);
			continue;
		}
		open.delete(key);
		landings.push(landing(ladder, climb.steps, byId, inside));
	}
	landings.sort((a, b) => a.at - b.at);
	return { tries, landings, fallbacks };
}

export function landingsOf(steps: readonly DerivedStep[]): Landing[] {
	return ladderOf(steps).landings;
}

function firstSeq(step: DerivedStep): number {
	return step.openings[0]?.seq ?? step.startSeq;
}

function climbKey(step: DerivedStep): string {
	return `${scopeKey(step.scope)}\n${step.nodeId}`;
}

function plainSubflow(step: DerivedStep, rung: StepRung): boolean {
	return (
		step.nodeType === "call" && rung.by === "flow" && rung.tier === undefined
	);
}

function inCascadeTry(
	step: DerivedStep,
	byId: ReadonlyMap<string, DerivedStep>,
): boolean {
	const seen = new Set<string>();
	for (
		let caller = step.scope ? byId.get(step.scope.parentStepId) : undefined;
		caller && !seen.has(caller.id);
		caller = caller.scope ? byId.get(caller.scope.parentStepId) : undefined
	) {
		seen.add(caller.id);
		if (caller.nodeType === "call" && cascadeTry(caller)) return true;
	}
	return false;
}

function cascadeTry(step: DerivedStep): boolean {
	return step.rung
		? step.rung.by === "flow" && step.rung.tier !== undefined
		: tierOf(step) !== null;
}

function laterSteps(ordered: readonly DerivedStep[]) {
	const next = new Map<string, DerivedStep>();
	const last = new Map<string, DerivedStep>();
	for (const step of ordered) {
		const key = climbKey(step);
		const before = last.get(key);
		if (before) next.set(before.id, step);
		last.set(key, step);
	}
	return next;
}

function tierOf(step: DerivedStep): string | null {
	const { tier } = step.outputs;
	return typeof tier === "string" ? tier : null;
}

function holds(outcome: StepOutcome | null): boolean {
	return (
		outcome !== null &&
		outcome !== "fail" &&
		outcome !== "error" &&
		outcome !== "try-again" &&
		outcome !== "stopped" &&
		outcome !== "interrupted"
	);
}

function lands(outcome: StepOutcome | null, rung: StepRung): boolean {
	if (outcome === null || outcome === "stopped" || outcome === "interrupted") {
		return false;
	}
	if (rung.by === "person") return outcome !== "try-again";
	return holds(outcome) || rung.last === true;
}

function tryRung(rung: StepRung): TryRung {
	if (rung.by === "rule" || rung.by === "person") return rung.by;
	return (rung.tier ?? 0) === 0 ? "first" : "later";
}

function olderRung(
	step: DerivedStep,
	climb: Climb,
	next: DerivedStep | undefined,
): StepRung | null {
	const asked = step.gateWaits.length > 0 && step.sessions.length === 0;
	const label = tierOf(step);
	if (label !== null) {
		if (asked) return { by: "person" };
		if (!onLadder(step.nodeType)) return null;
		const { by } = CASCADE_RUNGS[step.nodeType];
		const goesOn =
			next !== undefined &&
			(next.outcome === null ||
				(typeof next.outputs.tries === "number" && next.outputs.tries > 1));
		return {
			by,
			tier: label === (climb.firstLabel ?? label) ? 0 : 1,
			...(goesOn ? {} : { last: true as const }),
		};
	}
	if (asked && (step.nodeType === "decision" || step.nodeType === "value")) {
		return { by: "person", last: true };
	}
	switch (step.nodeType) {
		case "agent":
			return { by: "agent", last: true };
		case "call":
			return { by: "flow", last: true };
		case "decision":
			return { by: step.cost.calls > 0 ? "model" : "rule", last: true };
		case "value":
			return step.cost.calls > 0 ? { by: "model", last: true } : null;
		default:
			return null;
	}
}

function landing(
	ladder: Ladder,
	steps: readonly ClimbStep[],
	byId: ReadonlyMap<string, DerivedStep>,
	inside: ReadonlyMap<string, CostTally>,
): Landing {
	const last = steps[steps.length - 1] as ClimbStep;
	const person = steps.findLast(({ rung }) => rung.by === "person");
	const { step } = last;
	let cost = NO_COST;
	for (const each of steps) {
		cost = addCost(cost, each.step.cost);
		cost = addCost(cost, inside.get(each.step.id) ?? NO_COST);
	}
	return {
		ladder,
		nodeId: step.nodeId,
		nodeType: step.nodeType,
		via: viaOf(step, byId),
		scope: step.scope,
		stepId: step.id,
		at: step.endedAt ?? step.startedAt,
		rung: person
			? person.step.gateWaits.at(-1)?.answeredBy === "deadline"
				? "deadline"
				: "person"
			: !holds(step.outcome)
				? "none"
				: tryRung(last.rung),
		by: person ? "person" : last.rung.by,
		tier: tierOf(person?.step ?? step),
		tries: steps.length,
		cost,
		picked: steps.some(
			(each) => typeof each.step.outputs.confidence === "number",
		),
		unsure: steps.some((each) => typeof each.step.outputs.pick === "string"),
	};
}

function viaOf(
	step: DerivedStep,
	byId: ReadonlyMap<string, DerivedStep>,
): string | null {
	const calls: string[] = [];
	const seen = new Set<string>();
	for (
		let caller = step.scope ? byId.get(step.scope.parentStepId) : undefined;
		caller && !seen.has(caller.id);
		caller = caller.scope ? byId.get(caller.scope.parentStepId) : undefined
	) {
		seen.add(caller.id);
		calls.unshift(caller.nodeId);
	}
	return calls.length === 0 ? null : calls.join("/");
}

export type RunRung = {
	ladder: Ladder;
	nodeId: string;
	via?: string;
	rung: Rung;
	by: RungBy;
	tier: string | null;
	landed: number;
	costUsd: number;
	costEstimated: boolean;
	costMissing: number;
	picked?: number;
	unsure?: number;
};

export function runRungs(landings: readonly Landing[]): RunRung[] {
	const rows = new Map<string, RunRung>();
	for (const each of landings) {
		const key = [
			each.ladder,
			each.via ?? "",
			each.nodeId,
			each.rung,
			each.by,
			each.tier ?? "",
		].join("\n");
		const row = rows.get(key) ?? {
			ladder: each.ladder,
			nodeId: each.nodeId,
			...(each.via !== null ? { via: each.via } : {}),
			rung: each.rung,
			by: each.by,
			tier: each.tier,
			landed: 0,
			costUsd: 0,
			costEstimated: false,
			costMissing: 0,
			...(each.ladder === "choice" ? { picked: 0, unsure: 0 } : {}),
		};
		row.landed += 1;
		row.costUsd += each.cost.usd;
		row.costEstimated ||= each.cost.estimated;
		row.costMissing += each.cost.missing;
		if (row.picked !== undefined && each.picked) row.picked += 1;
		if (row.unsure !== undefined && each.unsure) row.unsure += 1;
		rows.set(key, row);
	}
	return [...rows.values()];
}
