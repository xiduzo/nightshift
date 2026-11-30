import type { LangGraphRunnableConfig } from "@langchain/langgraph";
import {
	type BranchPlace,
	branchPlaces,
	type FanOut,
	type Flow,
	type FlowNode,
} from "@nightshift/flows";
import { type RunState, type Scope, scopeKey } from "../../log";
import type { RunStateUpdate, RunStateValues } from "../state";

const placesOf = new WeakMap<Flow, Map<string, BranchPlace>>();

function places(flow: Flow): Map<string, BranchPlace> {
	let known = placesOf.get(flow);
	if (!known) {
		known = branchPlaces(flow);
		placesOf.set(flow, known);
	}
	return known;
}

export function placeOf(flow: Flow, nodeId: string): BranchPlace | null {
	return places(flow).get(nodeId) ?? null;
}

export function fanOutOf(flow: Flow, joinId: string): FanOut | null {
	for (const place of places(flow).values()) {
		if (place.fanOut.join === joinId) return place.fanOut;
	}
	return null;
}

export type Races = {
	running(scope: string, nodeId: string, abort: () => void): () => void;
	abort(scope: string, nodeId: string): void;
};

export function createRaces(): Races {
	const steps = new Map<string, () => void>();
	const at = (...parts: string[]) => parts.join("\u0000");
	return {
		running(scope, nodeId, abort) {
			const key = at(scope, nodeId);
			steps.set(key, abort);
			return () => {
				if (steps.get(key) === abort) steps.delete(key);
			};
		},
		abort(scope, nodeId) {
			steps.get(at(scope, nodeId))?.();
		},
	};
}

type BranchContext = { flow: Flow; races: Races };

const scopeOfConfig = (config: LangGraphRunnableConfig) =>
	scopeKey(
		(config.configurable?.scope as Parameters<typeof scopeKey>[0]) ?? null,
	);

export function outrun(
	flow: Flow,
	run: Pick<RunState, "edges" | "resumes">,
	nodeId: string,
	scope: Scope | null,
): boolean {
	const place = placeOf(flow, nodeId);
	const join = flow.nodes.find((n) => n.id === place?.fanOut.join);
	if (!place || join?.type !== "join" || join.wait !== "first") return false;
	const { fanOut } = place;
	const key = scopeKey(scope);
	const taken = run.edges.get(key)?.taken ?? [];
	const entries = new Set(fanOut.edges.map((e) => e.id));
	const onBranches = new Set(fanOut.branches.flatMap((b) => b.nodes));
	let began = -1;
	for (const edge of taken) {
		if (entries.has(edge.payload.edgeId)) began = Math.max(began, edge.seq);
	}
	for (const resume of run.resumes) {
		const { action, nodeId: from, scope: at } = resume.payload;
		if (
			action === "rerun" &&
			onBranches.has(from) &&
			scopeKey(at ?? null) === key
		) {
			began = Math.max(began, resume.seq);
		}
	}
	const first = taken.find((edge) => {
		if (edge.seq <= began || edge.payload.to !== join.id) return false;
		return placeOf(flow, edge.payload.from)?.fanOut === fanOut;
	});
	return !!first && placeOf(flow, first.payload.from)?.branch !== place.branch;
}

export function openRound(
	ctx: Pick<BranchContext, "flow">,
	state: Pick<RunStateValues, "joins">,
	from: string,
	outcome: string,
): RunStateUpdate {
	let joinId: string | null = null;
	for (const place of places(ctx.flow).values()) {
		const { fanOut } = place;
		if (fanOut.from === from && fanOut.outcome === outcome) {
			joinId = fanOut.join;
			break;
		}
	}
	if (!joinId) return {};
	const round = (state.joins?.[joinId]?.round ?? 0) + 1;
	return { joins: { [joinId]: { round, arrived: [], closed: false } } };
}

export function reopenRound(
	flow: Flow,
	state: Partial<Pick<RunStateValues, "joins">>,
	nodeId: string,
): RunStateUpdate {
	const place = placeOf(flow, nodeId);
	const atJoin = !place;
	const joinId = place?.fanOut.join ?? nodeId;
	const join = flow.nodes.find((n) => n.id === joinId);
	const round = state.joins?.[joinId];
	if (join?.type !== "join" || !round?.closed) return {};
	const arrived = atJoin
		? round.arrived
		: join.wait === "first"
			? []
			: round.arrived.filter(
					(a) => placeOf(flow, a.from)?.branch !== place.branch,
				);
	return {
		joins: { [joinId]: { round: round.round + 1, arrived, closed: false } },
	};
}

export function unreachableJoin(
	flow: Flow,
	state: Partial<Pick<RunStateValues, "joins">>,
	nodeId: string,
	onTheirWay: readonly string[],
): string | null {
	const place = placeOf(flow, nodeId);
	const joinId = place?.fanOut.join ?? nodeId;
	const join = flow.nodes.find((n) => n.id === joinId);
	const round = state.joins?.[joinId];
	const fanOut = place?.fanOut ?? fanOutOf(flow, joinId);
	if (join?.type !== "join" || !round || round.closed || !fanOut) return null;
	const reached = new Set(place ? [place.branch] : []);
	for (const from of [...round.arrived.map((a) => a.from), ...onTheirWay]) {
		const at = placeOf(flow, from);
		if (at?.fanOut === fanOut) reached.add(at.branch);
	}
	const holds =
		join.wait === "first"
			? reached.size > 0
			: fanOut.branches.every((branch) => reached.has(branch));
	return holds ? null : joinId;
}

export function arrive(
	ctx: BranchContext,
	state: Pick<RunStateValues, "joins">,
	from: string,
	join: FlowNode,
	at: number,
	config: LangGraphRunnableConfig,
): RunStateUpdate {
	const place = placeOf(ctx.flow, from);
	const round = state.joins?.[join.id];
	if (!place || place.fanOut.join !== join.id || !round) return {};
	if (join.type === "join" && join.wait === "first") {
		const scope = scopeOfConfig(config);
		for (const branch of place.fanOut.branches) {
			if (branch === place.branch) continue;
			for (const id of branch.nodes) ctx.races.abort(scope, id);
		}
	}
	return {
		joins: {
			[join.id]: {
				round: round.round,
				arrived: [{ from, at }],
				closed: false,
			},
		},
	};
}
