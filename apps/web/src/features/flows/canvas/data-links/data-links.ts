import { type DataLink, dataLinks, type Flow } from "@nightshift/flows";
import { type ReactFlowState, useStore } from "@xyflow/react";
import { useCallback, useMemo } from "react";
import type { EndOf } from "../edges";
import { sectionIdOf } from "../sections";
import { useFlowShape } from "../shape";
import type { DataCanvasEdge } from "./data-edge";

const PREFIX = "data:";

export function isDataEdgeId(id: string): boolean {
	return id.startsWith(PREFIX);
}

export type DataPair = { source: string; target: string; refs: string[] };

const pairKey = (pair: Pick<DataPair, "source" | "target">) =>
	`${pair.source} ${pair.target}`;

export function selectedDataPairs(
	links: readonly DataLink[],
	selected: string,
	endOf: EndOf,
): DataPair[] {
	const pairs = new Map<string, DataPair>();
	for (const link of links) {
		if (link.from !== selected && link.to !== selected) continue;
		const source = endOf(link.from);
		const target = endOf(link.to);
		if (source === target) continue;
		const key = pairKey({ source, target });
		let pair = pairs.get(key);
		if (!pair) {
			pair = { source, target, refs: [] };
			pairs.set(key, pair);
		}
		for (const ref of link.refs) {
			if (!pair.refs.includes(ref)) pair.refs.push(ref);
		}
	}
	return [...pairs.values()];
}

function hasHandle(
	state: ReactFlowState,
	id: string,
	type: "source" | "target",
): boolean {
	const bounds = state.nodeLookup.get(id)?.internals.handleBounds;
	return (bounds?.[type]?.length ?? 0) > 0;
}

const NO_EDGES: DataCanvasEdge[] = [];

export function useDataLinks(
	flow: Flow,
	selected: string | null,
	endOf: EndOf,
): DataCanvasEdge[] {
	const shape = useFlowShape(flow);
	const reading = selected !== null;
	const links = useMemo(
		() => (reading ? dataLinks(shape) : []),
		[shape, reading],
	);
	const pairs = useMemo(
		() => (selected === null ? [] : selectedDataPairs(links, selected, endOf)),
		[links, selected, endOf],
	);
	const drawable = useStore(
		useCallback(
			(state: ReactFlowState) =>
				pairs
					.filter(
						(pair) =>
							hasHandle(state, pair.source, "source") &&
							hasHandle(state, pair.target, "target"),
					)
					.map(pairKey)
					.join("\n"),
			[pairs],
		),
	);
	return useMemo(() => {
		if (drawable === "") return NO_EDGES;
		const shown = new Set(drawable.split("\n"));
		const nameOf = (id: string) => {
			const sectionId = sectionIdOf(id);
			if (sectionId !== undefined)
				return (
					shape.sections?.find((section) => section.id === sectionId)?.label ||
					sectionId
				);
			return shape.nodes.find((node) => node.id === id)?.label ?? id;
		};
		return pairs.flatMap((pair): DataCanvasEdge[] =>
			shown.has(pairKey(pair))
				? [
						{
							id: `${PREFIX}${pair.source}>${pair.target}`,
							type: "data",
							source: pair.source,
							target: pair.target,
							data: { refs: pair.refs },
							selectable: false,
							deletable: false,
							focusable: false,
							reconnectable: false,
							interactionWidth: 0,
							ariaLabel: `${nameOf(pair.target)} reads ${nameOf(pair.source)}`,
						},
					]
				: [],
		);
	}, [pairs, drawable, shape]);
}
