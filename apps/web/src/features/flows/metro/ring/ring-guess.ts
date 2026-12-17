import {
	type Flow,
	type FlowNode,
	NODE_FAMILY,
	runsEach,
	standInOutcomes,
	typedOutput,
} from "@nightshift/flows";

export type Guess = { key: string; why: string };

export type GuessSpot = { from: string; outcome: string };

const MOST = 2;

export function ringKeyOf(node: FlowNode): string {
	if (node.type === "decision") return node.by === "person" ? "gate" : "branch";
	return node.type;
}

export function guessNext(
	flow: Flow,
	spot: GuessSpot,
	others: readonly Flow[] = [],
): Guess[] {
	const from = flow.nodes.find((node) => node.id === spot.from);
	if (!from) return [];
	const atEnd = !flow.edges.some(
		(edge) => edge.from === spot.from && edge.outcome === spot.outcome,
	);
	const found: Guess[] = [];
	const add = (guess: Guess | null) => {
		if (guess && !found.some((each) => each.key === guess.key))
			found.push(guess);
	};
	if (atEnd) {
		add(openSplit(flow, spot.from));
		add(otherArmOfGate(from, spot.outcome));
		add(lineStarts(flow, from));
		add(handsOnList(from));
	}
	add(placedBefore(flow, from, spot, others));
	if (atEnd) add(noEnd(flow, from, spot.outcome));
	return found.slice(0, MOST);
}

function openSplit(flow: Flow, at: string): Guess | null {
	const joins = new Set(
		flow.nodes.filter((node) => node.type === "join").map((node) => node.id),
	);
	for (const node of flow.nodes) {
		const split = standInOutcomes(node).some(
			(outcome) =>
				flow.edges.filter(
					(edge) => edge.from === node.id && edge.outcome === outcome,
				).length > 1,
		);
		if (!split) continue;
		const after = reachable(flow, node.id);
		if (after.has(at) && ![...joins].some((join) => after.has(join)))
			return {
				key: "join",
				why: "The lines that split here have no Join yet.",
			};
	}
	return null;
}

function otherArmOfGate(from: FlowNode, outcome: string): Guess | null {
	if (from.type !== "decision" || from.by !== "person") return null;
	if (standInOutcomes(from)[0] === outcome) return null;
	return { key: "end", why: "The arm has nothing left to do." };
}

function lineStarts(flow: Flow, from: FlowNode): Guess | null {
	if (flow.start !== from.id || NODE_FAMILY[from.type] === "do") return null;
	return { key: "agent", why: "A line usually starts with work." };
}

function handsOnList(from: FlowNode): Guess | null {
	const list =
		runsEach(from) ||
		(typedOutput(from)?.schema as { type?: unknown } | undefined)?.type ===
			"array";
	return list
		? {
				key: "gate",
				why: "A list usually gets a look before anything acts on it.",
			}
		: null;
}

function placedBefore(
	flow: Flow,
	from: FlowNode,
	spot: GuessSpot,
	others: readonly Flow[],
): Guess | null {
	const kind = ringKeyOf(from);
	const counts = new Map<string, number>();
	for (const each of [flow, ...others]) {
		const nodes = new Map(each.nodes.map((node) => [node.id, node]));
		for (const edge of each.edges) {
			if (each === flow && edge.from === spot.from) continue;
			if (edge.outcome !== spot.outcome) continue;
			const source = nodes.get(edge.from);
			const target = nodes.get(edge.to);
			if (!source || !target || ringKeyOf(source) !== kind) continue;
			const key = ringKeyOf(target);
			counts.set(key, (counts.get(key) ?? 0) + 1);
		}
	}
	const best = [...counts].sort((a, b) => b[1] - a[1])[0];
	return best
		? {
				key: best[0],
				why: "You placed this after the same kind of step before.",
			}
		: null;
}

function noEnd(flow: Flow, from: FlowNode, outcome: string): Guess | null {
	if (standInOutcomes(from)[0] !== outcome)
		return { key: "end", why: "This arm has no End yet." };
	return flow.nodes.some((node) => node.type === "end")
		? null
		: { key: "end", why: "The flow has no End yet." };
}

function reachable(flow: Flow, from: string): Set<string> {
	const seen = new Set<string>();
	const queue = [from];
	while (queue.length > 0) {
		const at = queue.pop() as string;
		for (const edge of flow.edges)
			if (edge.from === at && !seen.has(edge.to)) {
				seen.add(edge.to);
				queue.push(edge.to);
			}
	}
	return seen;
}
