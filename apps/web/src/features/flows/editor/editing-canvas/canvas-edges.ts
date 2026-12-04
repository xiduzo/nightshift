import type { Flow } from "@nightshift/flows";
import { useMemo } from "react";
import {
	canvasEdges,
	type DataCanvasEdge,
	type FlowCanvasEdge,
	isOutsideId,
	type RouteBook,
	sectionIdOf,
	useDataLinks,
	type useOpenSection,
	type useSectionCanvas,
} from "../../canvas";
import type { Selection } from "../session";
import type { CanvasPreview, useCanvasNodes } from "./canvas-nodes";
import { useKeptElements } from "./kept-elements";

export type CanvasEdge = FlowCanvasEdge | DataCanvasEdge;

export function useCanvasEdges({
	flow,
	sections,
	routes,
	counts,
	selection,
	preview,
	view,
}: {
	flow: Flow;
	sections: ReturnType<typeof useSectionCanvas>;
	routes: RouteBook;
	counts: ReturnType<typeof useCanvasNodes>["counts"];
	selection: Selection;
	preview: CanvasPreview | undefined;
	view: ReturnType<typeof useOpenSection>["view"];
}) {
	const { groups, boxPositions } = sections;
	const edges = useMemo<FlowCanvasEdge[]>(
		() =>
			canvasEdges(flow, groups, {
				routes,
				errors: counts.edgeErrors,
				selected: selection?.kind === "edge" ? selection.id : undefined,
				boxes: boxPositions,
				endOf: sections.endOf,
				changes: preview?.edges,
			}).map((edge) =>
				[edge.source, edge.target].some(
					(end) => sectionIdOf(end) !== undefined || isOutsideId(end),
				)
					? { ...edge, deletable: false }
					: edge,
			),
		[
			flow,
			groups,
			routes,
			counts,
			selection,
			boxPositions,
			sections.endOf,
			preview,
		],
	);
	const dataEdges = useDataLinks(
		view,
		!preview && selection?.kind === "node" ? selection.id : null,
		sections.endOf,
	);
	const allEdges = useKeptElements(
		useMemo<CanvasEdge[]>(
			() => (dataEdges.length > 0 ? [...dataEdges, ...edges] : edges),
			[dataEdges, edges],
		),
	);
	const groupOf = useMemo(
		() => new Map(groups.map((group) => [group.id, group])),
		[groups],
	);
	return { allEdges, groupOf };
}
