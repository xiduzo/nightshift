import {
	type Flow,
	type FlowNode,
	outcomeColor,
	standInOutcomes,
} from "@nightshift/flows";
import { nodeMeta } from "../node-kinds";
import { metroLayout } from "./metro-layout";
import type { MetroMap, MetroTraffic } from "./metro-model";

export function shapeKey(flow: Flow): string {
	const nodes = new Map(flow.nodes.map((node) => [node.id, node]));
	return JSON.stringify([
		flow.start,
		flow.nodes.map((node) => {
			const outcomes = standInOutcomes(node);
			return [
				node.id,
				node.type,
				node.label ?? null,
				"status" in node ? node.status : null,
				"by" in node ? node.by : null,
				node.position.x,
				node.position.y,
				nodeMeta(node).label,
				outcomes,
				outcomes.map((outcome) => outcomeColor(node, outcome) ?? null),
			];
		}),
		flow.edges.map((edge) => {
			const source: FlowNode | undefined = nodes.get(edge.from);
			return [
				edge.id,
				edge.from,
				edge.to,
				edge.outcome,
				edge.max ?? null,
				source ? (outcomeColor(source, edge.outcome) ?? null) : null,
			];
		}),
	]);
}

type Kept = {
	key: string;
	traffic: MetroTraffic | undefined;
	building: boolean;
	map: MetroMap;
};

export class LayoutCache {
	#kept: Kept | null = null;

	of(flow: Flow, traffic: MetroTraffic | undefined, building: boolean) {
		const key = shapeKey(flow);
		const kept = this.#kept;
		if (
			kept?.key === key &&
			kept.traffic === traffic &&
			kept.building === building
		)
			return kept.map;
		const map = metroLayout(flow, traffic, building);
		this.#kept = { key, traffic, building, map };
		return map;
	}
}
