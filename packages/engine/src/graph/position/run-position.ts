import type { FlowNode } from "@nightshift/flows";
import {
	type DerivedStep,
	type EnginePayloads,
	type RunState,
	type Scope,
	scopeKey,
} from "../../log";
import { countVisits, deriveSteps } from "../../read";
import {
	heldOf,
	type Pending,
	type PendingParked,
	type PositionState,
	type RunStateUpdate,
	type RunStateValues,
} from "../state";

type NodeRef = Pick<FlowNode, "id">;
type EdgeTaken = { seq: number; payload: EnginePayloads["EdgeTaken"] };

export function isCutShort(step: Pick<DerivedStep, "outcome">): boolean {
	return (
		step.outcome === "stopped" ||
		step.outcome === "error" ||
		step.outcome === "interrupted"
	);
}

export type DoneStep = {
	step: DerivedStep;
	ended: EnginePayloads["StepEnded"];
	edge: EnginePayloads["EdgeTaken"] | null;
	edges: EnginePayloads["EdgeTaken"][];
};

export function commitVisit(
	node: NodeRef,
	visit: number,
): Pick<RunStateUpdate, "visits"> {
	return { visits: { [node.id]: visit } };
}

export type Held = {
	pending: Pending;
	step: DerivedStep | null;
};

export type Position = {
	held(node: NodeRef): Held | null;
	looping(node: NodeRef): boolean;
	latest(node: NodeRef): DerivedStep | null;
	uncommitted(node: NodeRef): DerivedStep | null;
	done(node: NodeRef): DoneStep | null;
	cursorBehind(node: NodeRef): number | null;
	nextVisit(node: NodeRef): number;
};

export function positionOf(
	state: PositionState,
	run: RunState,
	scope: Scope | null,
): Position {
	const key = scopeKey(scope);
	const latest = (node: NodeRef) =>
		deriveSteps(run).findLast(
			(s) => s.nodeId === node.id && scopeKey(s.scope) === key,
		) ?? null;
	const byId = (stepId: string | null) =>
		stepId ? (run.steps.get(stepId) ?? null) : null;
	const looping = (node: NodeRef) => Boolean(state.loops?.[node.id]);
	const uncommitted = (node: NodeRef) => {
		const logged = countVisits(run, node.id, key);
		if (logged <= (state.visits?.[node.id] ?? 0)) return null;
		return latest(node);
	};
	const holdOf = (node: NodeRef): Pending | null => {
		const pending = heldStep(state, node.id);
		if (pending?.kind !== "parked") return pending;
		const later = uncommitted(node);
		return later && later.id !== pending.stepId ? null : pending;
	};
	const unseen = (node: NodeRef): DerivedStep | null => {
		const pending = holdOf(node);
		if (!pending) return looping(node) ? latest(node) : uncommitted(node);
		const step = byId(pending.stepId);
		switch (pending.kind) {
			case "wait":
				return step;
			case "gate":
				return pending.answer === undefined ? null : step;
			case "parked":
				return step &&
					pending.openings !== undefined &&
					step.openings.length > pending.openings
					? step
					: null;
		}
	};
	return {
		held(node) {
			const pending = holdOf(node);
			return pending ? { pending, step: byId(pending.stepId) } : null;
		},
		looping,
		latest,
		uncommitted,
		done(node) {
			const step = unseen(node);
			if (!step || step.endedAt === null || isCutShort(step)) return null;
			return doneAfter(run, step, key);
		},
		cursorBehind(node) {
			let last = 0;
			for (const item of latest(node)?.items ?? []) {
				if (!item.open && item.index !== null) {
					last = Math.max(last, item.index);
				}
			}
			const cursor = state.loops?.[node.id]?.index ?? 0;
			return last > cursor ? last : null;
		},
		nextVisit: (node) => countVisits(run, node.id, key) + 1,
	};
}

function doneAfter(
	run: RunState,
	step: DerivedStep,
	key: string,
): DoneStep | null {
	const ended = step.openings.at(-1)?.end;
	if (!ended) return null;
	const finished = run.ends.some(
		(e) => e.payload.status === "finished" && e.seq > ended.seq,
	);
	if (finished) return null;
	let next = Number.POSITIVE_INFINITY;
	for (const other of run.steps.values()) {
		if (
			other.nodeId === step.nodeId &&
			other.startSeq > ended.seq &&
			scopeKey(other.scope) === key
		) {
			next = Math.min(next, other.startSeq);
		}
	}
	const edges = (run.edges.get(key)?.taken ?? []).filter(
		(e) => e.seq > ended.seq && e.seq < next && e.payload.from === step.nodeId,
	);
	return {
		step,
		ended: ended.payload,
		edge: edges[0]?.payload ?? null,
		edges: edges.map((e) => e.payload),
	};
}

export function heldStep(
	state: Pick<PositionState, "pending">,
	nodeId: string,
): Pending | null {
	return heldOf(state.pending)[nodeId] ?? null;
}

export function holdEnded(run: RunState, pending: Pending): boolean {
	if (pending.kind === "parked" || pending.stepId === null) return false;
	const step = run.steps.get(pending.stepId);
	if (step === undefined) return false;
	if (step.endedAt !== null) return true;
	return (
		pending.kind === "wait" &&
		!run.waits.some((wait) => wait.stepId === pending.stepId)
	);
}

export function takenUp(run: RunState, pending: PendingParked): PendingParked {
	const step = pending.stepId ? run.steps.get(pending.stepId) : undefined;
	return { ...pending, openings: step?.openings.length ?? 0 };
}

export type Front = {
	last: DerivedStep | null;
	movedOn: EdgeTaken | null;
};

export function frontOf(run: RunState, scope: Scope | null): Front {
	return front(run, scopeKey(scope));
}

export function latestFront(run: RunState): Front {
	return front(run, null);
}

function front(run: RunState, key: string | null): Front {
	const last =
		deriveSteps(run).findLast(
			(s) => key === null || scopeKey(s.scope) === key,
		) ?? null;
	const lastEdge =
		key === null ? run.lastEdge : (run.edges.get(key)?.taken.at(-1) ?? null);
	const movedOn =
		lastEdge && (!last || lastEdge.seq > last.startSeq) ? lastEdge : null;
	return { last, movedOn };
}

export function reenteredNode(run: RunState): string | null {
	const { last, movedOn } = frontOf(run, null);
	return last && !movedOn ? last.nodeId : null;
}

export function loggedVisits(
	flow: { nodes: readonly NodeRef[] },
	run: RunState,
	reopen: string | null,
): Record<string, number> {
	const visits: Record<string, number> = {};
	for (const node of flow.nodes) {
		const count = countVisits(run, node.id, "") - (node.id === reopen ? 1 : 0);
		if (count > 0) visits[node.id] = count;
	}
	return visits;
}

export function takeBackVisit(
	values: Partial<Pick<RunStateValues, "visits">>,
	nodeId: string | null,
): Pick<RunStateUpdate, "visits"> {
	const committed = nodeId ? (values.visits?.[nodeId] ?? 0) : 0;
	return nodeId && committed > 0
		? commitVisit({ id: nodeId }, committed - 1)
		: {};
}
