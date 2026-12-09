import type { Flow } from "@nightshift/flows";
import { moveNodes, sectionLevel } from "@nightshift/flows";
import { type useReactFlow, useStoreApi } from "@xyflow/react";
import type { Dispatch, SetStateAction } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
	type CanvasNode,
	type fitViewOptions,
	groupEdges,
	LayoutStopped,
	layoutFlow,
	layoutWithin,
	loadElk,
	type RouteBook,
	recordRoutes,
	sectionEnds,
	sectionIds,
	type useMeasured,
	writeRoutes,
} from "../../canvas";
import type { CanvasEdge } from "./canvas-edges";
import { measuredHandles } from "./measured-handles";

const LAYOUT_BUDGET_MS = 10_000;

export function useAutoLayout({
	flow,
	routes,
	setRoutes,
	routesKey,
	measured,
	onFlowChange,
	fitView,
	fit,
}: {
	flow: Flow;
	routes: RouteBook;
	setRoutes: Dispatch<SetStateAction<RouteBook>>;
	routesKey: string;
	measured: ReturnType<typeof useMeasured>[0];
	onFlowChange: (change: (flow: Flow) => Flow, gesture?: string) => void;
	fitView: ReturnType<typeof useReactFlow>["fitView"];
	fit: ReturnType<typeof fitViewOptions>;
}) {
	const store = useStoreApi<CanvasNode, CanvasEdge>();
	const running = useRef<AbortController | null>(null);
	const [laying, setLaying] = useState(false);
	const cancelLayout = useCallback(() => running.current?.abort(), []);
	useEffect(() => () => running.current?.abort(), []);
	const autoLayout = useCallback(async () => {
		if (running.current) return;
		const controller = new AbortController();
		running.current = controller;
		setLaying(true);
		const before = new Map(flow.nodes.map((node) => [node.id, node.position]));
		const routesBefore = routes;
		const { width, height, nodeLookup } = store.getState();
		const viewport = { width: width / 1.15, height: height / 1.15 };
		try {
			const folded = sectionIds(flow);
			const laid = await layoutWithin(
				await loadElk(),
				(layout) =>
					layoutFlow(flow, {
						layout,
						sizes: measured,
						...measuredHandles(nodeLookup),
						folded,
						viewport,
					}),
				{ signal: controller.signal, budgetMs: LAYOUT_BUDGET_MS },
			);
			const at = new Map(
				laid.flow.nodes.map((node) => [node.id, node.position]),
			);
			const laidGroups = groupEdges(laid.flow);
			const endsOf = (level: Flow) => sectionEnds(level, sectionIds(level));
			const book = Object.assign(
				{},
				...laid.inside.map((level) =>
					recordRoutes(
						laid.flow.nodes,
						laidGroups,
						level.routes,
						endsOf(level.flow),
					),
				),
				recordRoutes(
					laid.flow.nodes,
					laidGroups,
					laid.routes,
					endsOf(sectionLevel(flow, null)),
				),
			);
			setRoutes(book);
			writeRoutes(routesKey, book);
			onFlowChange((current) => moveNodes(current, at));
		} catch (error) {
			if (error instanceof LayoutStopped) {
				if (error.reason === "too-slow") {
					toast.error(
						"Auto layout took too long. Put parts of the flow in Sections and try again.",
					);
				}
				return;
			}
			toast.error("Could not lay out the flow. Try again.");
			return;
		} finally {
			running.current = null;
			setLaying(false);
		}
		requestAnimationFrame(() => void fitView({ ...fit, duration: 200 }));
		toast.info("Laid out the flow.", {
			action: {
				label: "Undo",
				onClick: () => {
					setRoutes(routesBefore);
					writeRoutes(routesKey, routesBefore);
					onFlowChange((current) => moveNodes(current, before));
				},
			},
		});
	}, [
		flow,
		routes,
		routesKey,
		measured,
		onFlowChange,
		fitView,
		fit,
		store,
		setRoutes,
	]);
	return { autoLayout, cancelLayout, laying };
}
