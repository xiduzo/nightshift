import type { Flow, Outcome } from "@nightshift/flows";
import {
	addEdge,
	nodesWithin,
	removeEdge,
	sectionBoundary,
} from "@nightshift/flows";
import type {
	Connection,
	EdgeChange,
	IsValidConnection,
	NodeChange,
} from "@xyflow/react";
import { useCallback, useRef } from "react";
import {
	type CanvasNode,
	isDataEdgeId,
	sectionIdOf,
	type useMeasured,
} from "../../canvas";
import {
	applyNodeSelection,
	type Selection,
	type SelectionSetter,
	withoutNodes,
} from "../session";
import type { CanvasEdge, useCanvasEdges } from "./canvas-edges";
import { withNodeChanges } from "./node-moves";

export function useNodeChanges({
	applyDimensions,
	onFlowChange,
	onSelect,
	onMoving,
}: {
	applyDimensions: ReturnType<typeof useMeasured>[1];
	onFlowChange: (change: (flow: Flow) => Flow, gesture?: string) => void;
	onSelect: SelectionSetter;
	onMoving: (active: boolean) => void;
}) {
	const drags = useRef({ count: 0, active: false });

	const onNodesChange = useCallback(
		(changes: NodeChange<CanvasNode>[]) => {
			applyDimensions(changes);
			const sectionMoves = new Map<string, { x: number; y: number }>();
			const moves: { id: string; position: { x: number; y: number } }[] = [];
			let dragging: boolean | undefined;
			for (const change of changes) {
				if (change.type !== "position") continue;
				dragging ||= change.dragging;
				if (!change.position) continue;
				const sectionId = sectionIdOf(change.id);
				if (sectionId !== undefined)
					sectionMoves.set(sectionId, change.position);
				else moves.push({ id: change.id, position: change.position });
			}
			const removed = changes.flatMap((change) =>
				change.type === "remove" && sectionIdOf(change.id) === undefined
					? [change.id]
					: [],
			);
			let gesture: string | undefined;
			let stopped = false;
			if (dragging !== undefined && removed.length === 0) {
				if (dragging && !drags.current.active) {
					drags.current = { count: drags.current.count + 1, active: true };
					onMoving(true);
				}
				gesture = drags.current.active
					? `drag:${drags.current.count}`
					: "nudge";
				if (!dragging && drags.current.active) {
					drags.current.active = false;
					stopped = true;
				}
			}
			if (moves.length > 0 || sectionMoves.size > 0 || removed.length > 0) {
				onFlowChange(
					(current) =>
						withNodeChanges(current, { sectionMoves, moves, removed }),
					gesture,
				);
			}
			if (stopped) onMoving(false);
			const selects = changes.flatMap((change) =>
				change.type === "select"
					? [{ id: change.id, selected: change.selected }]
					: [],
			);
			if (selects.length > 0) {
				onSelect((current) => applyNodeSelection(current, selects));
			}
			if (removed.length > 0) {
				const gone = new Set(removed);
				onSelect((current) => withoutNodes(current, gone));
			}
		},
		[applyDimensions, onFlowChange, onSelect, onMoving],
	);
	return { onNodesChange };
}

export function useEdgeChanges({
	groupOf,
	selection,
	onFlowChange,
	onSelect,
}: {
	groupOf: ReturnType<typeof useCanvasEdges>["groupOf"];
	selection: Selection;
	onFlowChange: (change: (flow: Flow) => Flow, gesture?: string) => void;
	onSelect: SelectionSetter;
}) {
	const boxSelecting = useRef(false);
	const live = useRef({ groupOf, selection });
	live.current = { groupOf, selection };

	const onEdgesChange = useCallback(
		(all: EdgeChange<CanvasEdge>[]) => {
			const { groupOf, selection } = live.current;
			const changes = all.filter(
				(change) => !("id" in change && isDataEdgeId(change.id)),
			);
			const ids = (id: string) =>
				groupOf.get(id)?.edges.map((edge) => edge.id) ?? [id];
			const selected = selection?.kind === "edge" ? selection.id : undefined;
			const removed = changes.flatMap((change) => {
				if (change.type !== "remove") return [];
				const inGroup = ids(change.id);
				return selected && inGroup.includes(selected) ? [selected] : inGroup;
			});
			if (removed.length > 0) {
				onFlowChange((current) =>
					removed.reduce((next, id) => removeEdge(next, id), current),
				);
			}
			for (const change of changes) {
				if (change.type !== "select" && change.type !== "remove") continue;
				if (change.type === "select" && boxSelecting.current) continue;
				const inGroup = ids(change.id);
				const isIn = (current: Selection) =>
					current?.kind === "edge" && inGroup.includes(current.id);
				onSelect((current) =>
					change.type === "select" && change.selected
						? isIn(current)
							? current
							: { kind: "edge", id: change.id }
						: isIn(current)
							? null
							: current,
				);
			}
		},
		[onFlowChange, onSelect],
	);
	return { boxSelecting, onEdgesChange };
}

export function useConnect({
	flow,
	onFlowChange,
	onSelect,
}: {
	flow: Flow;
	onFlowChange: (change: (flow: Flow) => Flow, gesture?: string) => void;
	onSelect: SelectionSetter;
}) {
	const flowRef = useRef(flow);
	flowRef.current = flow;

	const onConnect = useCallback(
		(connection: Connection) => {
			const flow = flowRef.current;
			const target = targetOf(flow, connection.target);
			if (!connection.sourceHandle || !target) return;
			const result = addEdge(
				flow,
				connection.source,
				connection.sourceHandle as Outcome,
				target,
			);
			if (!result) return;
			onFlowChange(() => result.flow);
			onSelect({ kind: "edge", id: result.id });
		},
		[onFlowChange, onSelect],
	);

	const isValidConnection = useCallback<IsValidConnection<CanvasEdge>>(
		(connection) => {
			const flow = flowRef.current;
			const target = targetOf(flow, connection.target);
			if (!target || sectionIdOf(connection.source) !== undefined) return false;
			return !flow.edges.some(
				(edge) =>
					edge.from === connection.source &&
					edge.outcome === connection.sourceHandle &&
					edge.to === target,
			);
		},
		[],
	);
	return { onConnect, isValidConnection };
}

function targetOf(flow: Flow, target: string): string | null {
	const sectionId = sectionIdOf(target);
	if (sectionId === undefined) return target;
	const section = flow.sections?.find((s) => s.id === sectionId);
	return section
		? sectionBoundary(flow, nodesWithin(flow, section)).entry
		: null;
}
