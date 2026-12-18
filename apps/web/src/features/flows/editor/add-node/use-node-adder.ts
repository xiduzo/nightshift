import {
	addCalledNode,
	addNodeAfter,
	type Flow,
	type NodeDefaults,
	nodeOutcomes,
	type Position,
	type ProjectFlowMap,
} from "@nightshift/flows";
import { useMemo } from "react";
import type { Ghost, MetroBuilder, RingChoice } from "../../metro";
import type { EditingSession } from "../session";
import { useEditingSession } from "../session";
import { CATALOG, type CatalogEntry } from "./catalog";
import { useRecentNodes } from "./recent-nodes";
import { useMyKits } from "./use-my-kits";

const AFTER_GAP = 320;
const OUTCOME_GAP = 160;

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
	const { draft: flow } = useEditingSession(session);
	const myKits = useMyKits({
		projectId,
		flowName,
		flows,
		draft: flow,
		open: !disabled,
		canCopy: canCopyKits,
	});
	const recent = useRecentNodes();
	const entries = useMemo(
		() => [...CATALOG, ...myKits.entries],
		[myKits.entries],
	);

	const commit = ({ flow: next, id }: { flow: Flow; id: string }) => {
		session.add(next);
		session.select(id);
	};

	const place = async (ghost: Ghost, entry: CatalogEntry) => {
		const { add } = entry;
		if (add.kind === "node") {
			recent.remember(add.item);
			const now = session.get().draft;
			commit(
				addNodeAfter(
					now,
					add.item,
					ghost.from,
					spotAfter(now, ghost),
					defaults,
					ghost.outcome,
				),
			);
			return;
		}
		const name = add.from
			? await myKits.copyHere(add.flow, add.from)
			: add.flow;
		if (name === null) return;
		const now = session.get().draft;
		commit(addCalledNode(now, name, spotAfter(now, ghost), ghost));
	};

	const choices = useMemo(
		(): RingChoice[] =>
			entries.map((entry) => ({
				key: entry.key,
				family: entry.family,
				label: entry.label,
				icon: entry.icon,
				kit: entry.add.kind === "kit",
				blurb: entry.blurb,
			})),
		[entries],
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
			const entry = entries.find((candidate) => candidate.key === key);
			if (!entry || disabled) return;
			void place(ghost, entry);
		},
	};

	return { builder };
}

function spotAfter(flow: Flow, ghost: Ghost): Position {
	const source = flow.nodes.find((node) => node.id === ghost.from);
	if (!source) return { x: 0, y: 0 };
	const index = Math.max(0, nodeOutcomes(source).indexOf(ghost.outcome));
	return {
		x: source.position.x + AFTER_GAP,
		y: source.position.y + index * OUTCOME_GAP,
	};
}
