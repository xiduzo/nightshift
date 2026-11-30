import {
	copyNodes,
	type Flow,
	type FlowClip,
	pasteNodes,
	removeNode,
} from "@nightshift/flows";
import { useReactFlow, useStoreApi } from "@xyflow/react";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import type { EditingSession } from "../session";
import { type Selection, selectedNodeIds } from "../session";

const PASTE_STEP = 32;
const GRID = 8;

let copied: FlowClip | null = null;

function nodesToCopy(flow: Flow, selection: Selection): string[] {
	if (selection?.kind === "section")
		return (
			flow.sections?.find((section) => section.id === selection.id)?.nodes ?? []
		);
	return selectedNodeIds(selection);
}

const snap = (value: number) => Math.round(value / GRID) * GRID;

export function useFlowClipboard(session: EditingSession) {
	const { screenToFlowPosition } = useReactFlow();
	const store = useStoreApi();

	const pointer = useRef<{ x: number; y: number } | null>(null);
	useEffect(() => {
		const onMove = (event: PointerEvent) => {
			pointer.current = { x: event.clientX, y: event.clientY };
		};
		window.addEventListener("pointermove", onMove);
		return () => window.removeEventListener("pointermove", onMove);
	}, []);
	const lastPaste = useRef({ at: "", times: 0 });

	const copy = (): boolean => {
		const { draft, selection } = session.get();
		const clip = copyNodes(draft, nodesToCopy(draft, selection));
		if (!clip) return false;
		copied = clip;
		lastPaste.current = { at: "", times: 0 };
		const count = clip.nodes.length;
		toast.success(
			`Copied ${count} ${count === 1 ? "node" : "nodes"}. Press ⌘/Ctrl + V to paste.`,
		);
		return true;
	};

	const cut = (): boolean => {
		const { draft, selection } = session.get();
		const ids = nodesToCopy(draft, selection);
		const clip = copyNodes(draft, ids);
		if (!clip) return false;
		copied = clip;
		lastPaste.current = { at: "", times: 0 };
		session.edit((current) => ids.reduce(removeNode, current));
		session.select(null);
		return true;
	};

	const paste = (): boolean => {
		const clip = copied;
		if (!clip) return false;
		const left = Math.min(...clip.nodes.map((node) => node.position.x));
		const top = Math.min(...clip.nodes.map((node) => node.position.y));
		const rect = store.getState().domNode?.getBoundingClientRect();
		const at = pointer.current;
		const over =
			at &&
			rect &&
			at.x >= rect.left &&
			at.x <= rect.right &&
			at.y >= rect.top &&
			at.y <= rect.bottom;
		const anchor = over
			? screenToFlowPosition(at)
			: { x: left + PASTE_STEP, y: top + PASTE_STEP };
		const spot = `${snap(anchor.x)},${snap(anchor.y)}`;
		const times =
			lastPaste.current.at === spot ? lastPaste.current.times + 1 : 0;
		lastPaste.current = { at: spot, times };
		const result = pasteNodes(session.get().draft, clip, {
			x: snap(anchor.x - left) + times * PASTE_STEP,
			y: snap(anchor.y - top) + times * PASTE_STEP,
		});
		session.add(result.flow);
		const [first, ...rest] = result.ids;
		if (first !== undefined)
			session.select(
				rest.length === 0
					? { kind: "node", id: first }
					: { kind: "nodes", ids: result.ids },
			);
		return true;
	};

	return { copy, cut, paste };
}
