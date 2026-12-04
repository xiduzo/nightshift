import type { NodeSample } from "@nightshift/client";
import type { Flow, FlowCheck, FlowIssue } from "@nightshift/flows";
import { useMemo } from "react";
import type { DiffMark, FlowCanvasNode } from "../../canvas";
import {
	type CanvasNode,
	type useMeasured,
	useOpenSection,
	useSectionCanvas,
} from "../../canvas";
import type { TestMarksApi } from "../../test-run";
import {
	type Selection,
	selectedNodeIds,
	selectedSectionIds,
} from "../session";
import { issuesByPlace } from "./issues-by-place";
import { useKeptElements } from "./kept-elements";
import { viewerOf } from "./node-viewer";

export type CanvasPreview = {
	nodes: ReadonlyMap<string, DiffMark>;
	edges: ReadonlyMap<string, "added" | "removed">;
};

const NO_ISSUES: FlowIssue[] = [];

export function useCanvasNodes({
	flow,
	check,
	selection,
	openSection,
	measured,
	preview,
	samples,
	test,
}: {
	flow: Flow;
	check: FlowCheck;
	selection: Selection;
	openSection: string | null;
	measured: ReturnType<typeof useMeasured>[0];
	preview: CanvasPreview | undefined;
	samples: ReadonlyMap<string, NodeSample> | null | undefined;
	test: TestMarksApi | undefined;
}) {
	const counts = useMemo(() => issuesByPlace(check), [check]);

	const open = useOpenSection(flow, openSection);
	const view = open.view;

	const selectedSections = useMemo(
		() => selectedSectionIds(selection),
		[selection],
	);
	const sections = useSectionCanvas(view, {
		outside: open.section ? { flow, open: open.section.id } : undefined,
		measured,
		editable: !preview,
		issues: counts.bySection,
		selectedSections,
	});
	const { hidden } = sections;

	const marks = preview ? undefined : test?.marks;
	const pinned = preview ? undefined : test?.pinned;
	const derived = useMemo<CanvasNode[]>(() => {
		const selected = new Set(selectedNodeIds(selection));
		const flowNodes = view.nodes.flatMap((node): FlowCanvasNode[] =>
			hidden.has(node.id)
				? []
				: [
						{
							id: node.id,
							type: node.type,
							position: node.position,
							measured: measured[node.id],
							selected: !preview && selected.has(node.id),
							data: {
								node,
								isStart: view.start === node.id,
								issues: counts.byNode.get(node.id) ?? NO_ISSUES,
								change: preview?.nodes.get(node.id),
								...(preview ? {} : viewerOf(node, samples, marks, pinned)),
							},
						},
					],
		);
		return [...flowNodes, ...sections.boxes];
	}, [
		view.nodes,
		view.start,
		counts,
		measured,
		selection,
		hidden,
		sections.boxes,
		preview,
		samples,
		marks,
		pinned,
	]);
	const nodes = useKeptElements(derived);
	return { counts, open, view, sections, nodes };
}
