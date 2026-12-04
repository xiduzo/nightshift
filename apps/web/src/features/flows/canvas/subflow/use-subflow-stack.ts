import type { Flow } from "@nightshift/flows";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFlowShape } from "../shape";
import {
	enterSubflow,
	leaveSubflowTo,
	type SubflowStack,
	type SubflowViewport,
	subflowKey,
} from "./subflow-stack";

const FIELD_SELECTOR =
	"input, textarea, select, [contenteditable='true'], [role='dialog'], [role='alertdialog'], [role='menu'], [role='listbox'], [data-slot$='-content']";

export function readSubflowKey(event: KeyboardEvent): "in" | "up" | null {
	const target = event.target as HTMLElement | null;
	return subflowKey({
		key: event.key,
		metaKey: event.metaKey,
		ctrlKey: event.ctrlKey,
		altKey: event.altKey,
		defaultPrevented: event.defaultPrevented,
		inField: Boolean(target?.closest?.(FIELD_SELECTOR)),
	});
}

export function useSubflowStack({
	flow,
	selectedNodeId,
	beforeEnter,
}: {
	flow: Flow;
	selectedNodeId: string | null;
	beforeEnter: () => void;
}) {
	const { nodes } = useFlowShape(flow);
	const [stack, setStack] = useState<SubflowStack>([]);
	const beforeEnterRef = useRef(beforeEnter);
	beforeEnterRef.current = beforeEnter;

	const enter = useCallback(
		(nodeId: string, called: string, viewport?: SubflowViewport) => {
			if (called === "") return;
			beforeEnterRef.current();
			setStack((current) =>
				enterSubflow(current, { nodeId, flow: called }, viewport),
			);
		},
		[],
	);
	const goTo = useCallback(
		(depth: number) => setStack((current) => leaveSubflowTo(current, depth)),
		[],
	);

	const callOf = useCallback(
		(nodeId: string | null) => {
			const node = nodes.find((candidate) => candidate.id === nodeId);
			return node?.type === "call" && node.flow !== "" ? node : null;
		},
		[nodes],
	);
	const enterNode = useCallback(
		(nodeId: string) => {
			const node = callOf(nodeId);
			if (node) enter(node.id, node.flow);
		},
		[callOf, enter],
	);
	const selected = useMemo(
		() => callOf(selectedNodeId),
		[callOf, selectedNodeId],
	);

	const depth = stack.length;
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			const key = readSubflowKey(event);
			if (key === "up" && depth > 0) {
				event.preventDefault();
				goTo(depth - 1);
			} else if (key === "in" && depth === 0 && selected) {
				event.preventDefault();
				enter(selected.id, selected.flow);
			}
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [depth, selected, enter, goTo]);

	return { stack, inside: depth > 0, enter, enterNode, goTo };
}
