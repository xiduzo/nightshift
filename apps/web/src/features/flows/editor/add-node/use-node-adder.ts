import {
	addCalledNode,
	addNode,
	addNodeAfter,
	type Flow,
	type FlowNode,
	NEW_NODE_TAKES,
	type NodeDefaults,
	nodeOutcomes,
	type Position,
	type ProjectFlowMap,
	updateNode,
	type ValuePresetName,
	type ValuePresetResult,
} from "@nightshift/flows";
import { useReactFlow } from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PaletteItem } from "../../canvas";
import { freeSpot, useNewNodeSpot } from "../../canvas";
import type { Ghost, MetroBuilder, RingChoice } from "../../metro";
import type { EditingSession } from "../session";
import { useSettledSession } from "../session";
import { CATALOG, type CatalogAdd, type CatalogEntry } from "./catalog";
import { opensAddNode, trackFocusInput } from "./open-keys";
import { useRecentNodes } from "./recent-nodes";
import { useMyKits } from "./use-my-kits";

type KitAdd = Extract<CatalogAdd, { kind: "kit" }>;

const NODE_WIDTH = 224;
const AFTER_GAP = 96;
const OUTCOME_GAP = 160;

type Point = { x: number; y: number };

export function useNodeAdder({
	session,
	projectId,
	flowName,
	flows,
	defaults,
	disabled,
	canCopyKits,
}: {
	session: EditingSession;
	projectId: string;
	flowName: string;
	flows: ProjectFlowMap | undefined;
	defaults: NodeDefaults | undefined;
	disabled: boolean;
	canCopyKits: boolean;
}) {
	const { draft: flow, selection } = useSettledSession(session);
	const [open, setOpen] = useState(false);
	const [preset, setPreset] = useState<ValuePresetName | null>(null);
	const anchor = useRef<Point | undefined>(undefined);
	const link = useRef<Ghost | null>(null);
	const spot = useNewNodeSpot();
	const { getInternalNode } = useReactFlow();
	const myKits = useMyKits({
		projectId,
		flowName,
		flows,
		draft: flow,
		open,
		canCopy: canCopyKits,
	});
	const recent = useRecentNodes();

	const show = useCallback(
		(at?: Point) => {
			if (disabled) return;
			anchor.current = at;
			setOpen(true);
		},
		[disabled],
	);

	const close = useCallback(() => {
		setOpen(false);
		setPreset(null);
		anchor.current = undefined;
		link.current = null;
	}, []);

	useEffect(() => {
		if (disabled) close();
	}, [disabled, close]);

	const disabledRef = useRef(disabled);
	disabledRef.current = disabled;
	useEffect(() => {
		const focus = trackFocusInput(window);
		const onKeyDown = (event: KeyboardEvent) => {
			if (disabledRef.current) return;
			if (!opensAddNode(event, focus.history(), document.body)) return;
			event.preventDefault();
			focus.keep();
			anchor.current = undefined;
			setOpen(true);
		};
		window.addEventListener("keydown", onKeyDown);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
			focus.stop();
		};
	}, []);

	const linkedFrom = link.current?.from;
	const fromId =
		linkedFrom ?? (selection?.kind === "node" ? selection.id : undefined);
	const from = flow.nodes.find((node) => node.id === fromId) ?? null;

	const after = (node: FlowNode): Position => {
		const width = getInternalNode(node.id)?.measured.width ?? NODE_WIDTH;
		return freeSpot(flow, {
			x: node.position.x + width + AFTER_GAP,
			y: node.position.y,
		});
	};

	const through = (now: Flow, ghost: Ghost): Position => {
		const source = now.nodes.find((node) => node.id === ghost.from);
		if (!source) return spot(now);
		const index = Math.max(0, nodeOutcomes(source).indexOf(ghost.outcome));
		const at = after(source);
		return freeSpot(now, { x: at.x, y: at.y + index * OUTCOME_GAP });
	};

	const place = (item: PaletteItem) => {
		const ghost = link.current;
		if (ghost)
			return addNodeAfter(
				flow,
				item,
				ghost.from,
				through(flow, ghost),
				defaults,
				ghost.outcome,
			);
		return from && NEW_NODE_TAKES[item] === "value"
			? addNodeAfter(flow, item, from.id, after(from), defaults)
			: addNode(flow, item, spot(flow, anchor.current), defaults);
	};

	const commit = ({ flow: next, id }: { flow: Flow; id: string }) => {
		session.add(next);
		session.select({ kind: "node", id });
	};

	const addKit = async ({ flow: called, from: project }: KitAdd) => {
		const at = anchor.current;
		const ghost = link.current;
		const name = project ? await myKits.copyHere(called, project) : called;
		if (name === null) return;
		const now = session.get().draft;
		commit(
			ghost
				? addCalledNode(now, name, through(now, ghost), ghost)
				: addCalledNode(now, name, spot(now, at)),
		);
	};

	const pick = (entry: CatalogEntry) => {
		if (disabled) return;
		if (entry.add.kind === "preset") {
			setPreset(entry.add.preset);
			setOpen(true);
			return;
		}
		if (entry.add.kind === "kit") void addKit(entry.add);
		else {
			recent.remember(entry.add.item);
			commit(place(entry.add.item));
		}
		close();
	};

	const drop = (key: string, at: Point) => {
		if (disabled) return;
		const entry = [...CATALOG, ...myKits.entries].find(
			(candidate) => candidate.key === key,
		);
		if (!entry) return;
		anchor.current = at;
		if (entry.add.kind === "preset") {
			setPreset(entry.add.preset);
			setOpen(true);
			return;
		}
		if (entry.add.kind === "kit") void addKit(entry.add);
		else {
			recent.remember(entry.add.item);
			const now = session.get().draft;
			commit(addNode(now, entry.add.item, spot(now, at), defaults));
		}
		anchor.current = undefined;
	};

	const applyPreset = ({ expression, output }: ValuePresetResult) => {
		const added = place("value");
		recent.remember("value");
		commit({
			id: added.id,
			flow: updateNode(added.flow, added.id, (node) =>
				node.type === "value" ? { ...node, expression, output } : node,
			),
		});
		close();
	};

	const choices = useMemo(
		(): RingChoice[] =>
			[...CATALOG, ...myKits.entries].map((entry) => ({
				key: entry.key,
				family: entry.family,
				label: entry.label,
				icon: entry.icon,
				kit: entry.add.kind === "kit",
				blurb: entry.blurb,
			})),
		[myKits.entries],
	);

	const others = useMemo(
		() =>
			Object.entries(flows ?? {}).flatMap(([name, each]) =>
				name !== flowName && each ? [each] : [],
			),
		[flows, flowName],
	);

	const builder: MetroBuilder = {
		choices,
		recent: recent.items,
		others,
		place: (ghost, key) => {
			const entry = [...CATALOG, ...myKits.entries].find(
				(candidate) => candidate.key === key,
			);
			if (!entry || disabled) return;
			link.current = ghost;
			pick(entry);
		},
	};

	return {
		builder,
		open,
		show,
		close,
		flow,
		from,
		preset,
		closePreset: () => setPreset(null),
		myKits: myKits.entries,
		recent: recent.items,
		pick,
		drop,
		applyPreset,
	};
}

export type NodeAdder = ReturnType<typeof useNodeAdder>;
