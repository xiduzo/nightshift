import type { FlowRoutes } from "@nightshift/client";
import type { Flow, FlowNode } from "@nightshift/flows";

export type StationFacts = FlowRoutes["stations"][string];

export type StationNumber = {
	nodeId: string;
	name: string;
	value: number;
	share: number;
};

export function nameOf(node: FlowNode): string {
	return node.label?.trim() || node.id;
}

export function median(values: readonly number[]): number | null {
	if (values.length === 0) return null;
	const sorted = [...values].sort((a, b) => a - b);
	const mid = Math.floor(sorted.length / 2);
	return sorted.length % 2
		? (sorted[mid] as number)
		: ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
}

export function average(values: readonly number[]): number | null {
	if (values.length === 0) return null;
	return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function ranked(
	flow: Flow,
	routes: FlowRoutes,
	measure: (facts: StationFacts) => number | null,
	count: number,
): StationNumber[] {
	const rows = flow.nodes.flatMap((node) => {
		const facts = routes.stations[node.id];
		const value = facts ? measure(facts) : null;
		return value && value > 0
			? [{ nodeId: node.id, name: nameOf(node), value }]
			: [];
	});
	const top = Math.max(0, ...rows.map((row) => row.value));
	return rows
		.sort((a, b) => b.value - a.value)
		.slice(0, count)
		.map((row) => ({ ...row, share: top > 0 ? row.value / top : 0 }));
}

export function topSpend(flow: Flow, routes: FlowRoutes): StationNumber[] {
	return ranked(flow, routes, (facts) => facts.costUsd, 3).filter(
		(row) => row.value >= 0.01,
	);
}

const WAITS: ReadonlySet<FlowNode["type"]> = new Set([
	"agent",
	"call",
	"decision",
	"wait",
	"service",
	"lease",
]);

export function topWaits(flow: Flow, routes: FlowRoutes): StationNumber[] {
	const waiting = new Set(
		flow.nodes.filter((node) => WAITS.has(node.type)).map((node) => node.id),
	);
	return ranked(
		{ ...flow, nodes: flow.nodes.filter((node) => waiting.has(node.id)) },
		routes,
		(facts) => average(facts.ms),
		4,
	).filter((row) => row.value >= 30_000);
}
