import { type NodeSample, pinProblem } from "@nightshift/client";
import {
	type Flow,
	type FlowNode,
	standInOutcomes,
	standsIn,
} from "@nightshift/flows";
import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuGroup,
	ContextMenuItem,
	ContextMenuLabel,
	ContextMenuRadioGroup,
	ContextMenuRadioItem,
	ContextMenuSeparator,
	ContextMenuSub,
	ContextMenuSubContent,
	ContextMenuSubTrigger,
	ContextMenuTrigger,
} from "@nightshift/ui/components/context-menu";
import { PinIcon, PinOffIcon, SkipForwardIcon } from "lucide-react";
import {
	type KeyboardEvent,
	type MouseEvent,
	type ReactNode,
	useRef,
	useState,
} from "react";
import { outcomeLabel } from "../canvas";
import { markOf } from "./marks";
import type { TestMarksApi } from "./use-test-marks";

function nodeUnder(target: EventTarget | null, flow: Flow): FlowNode | null {
	if (!(target instanceof Element)) return null;
	const id = target.closest(".react-flow__node")?.getAttribute("data-id");
	return flow.nodes.find((node) => node.id === id) ?? null;
}

function openAt(element: Element) {
	const box = element.getBoundingClientRect();
	element.dispatchEvent(
		new globalThis.MouseEvent("contextmenu", {
			bubbles: true,
			cancelable: true,
			clientX: box.left + box.width / 2,
			clientY: box.top + box.height / 2,
		}),
	);
}

export function NodeMenu({
	flow,
	samples,
	test,
	children,
}: {
	flow: Flow;
	samples: ReadonlyMap<string, NodeSample> | null | undefined;
	test: TestMarksApi;
	children: ReactNode;
}) {
	const [menu, setMenu] = useState<{ open: boolean; nodeId: string | null }>({
		open: false,
		nodeId: null,
	});
	const found = useRef<string | null>(null);
	const node = flow.nodes.find((candidate) => candidate.id === menu.nodeId);

	const onContextMenuCapture = (event: MouseEvent) => {
		const under = nodeUnder(event.target, flow);
		if (under === null) {
			found.current = null;
			event.stopPropagation();
			return;
		}
		found.current = under.id;
		if (event.clientX === 0 && event.clientY === 0) {
			event.preventDefault();
			event.stopPropagation();
			const element = (event.target as Element).closest(".react-flow__node");
			if (element) openAt(element);
		}
	};
	const onKeyDown = (event: KeyboardEvent) => {
		const menuKey =
			event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey);
		if (!menuKey || !(event.target instanceof Element)) return;
		const element = event.target.closest(".react-flow__node");
		if (!element || nodeUnder(element, flow) === null) return;
		event.preventDefault();
		openAt(element);
	};

	return (
		<ContextMenu
			open={menu.open && node !== undefined}
			onOpenChange={(open) => {
				if (!open) {
					setMenu((current) => ({ ...current, open: false }));
					return;
				}
				const nodeId = found.current;
				found.current = null;
				if (nodeId !== null) setMenu({ open: true, nodeId });
			}}
		>
			<ContextMenuTrigger
				className="h-full w-full"
				onContextMenuCapture={onContextMenuCapture}
				onKeyDown={onKeyDown}
			>
				{children}
			</ContextMenuTrigger>
			<ContextMenuContent className="w-60">
				{node ? (
					<NodeMenuItems
						node={node}
						sample={samples?.get(node.id)}
						test={test}
					/>
				) : null}
			</ContextMenuContent>
		</ContextMenu>
	);
}

function NodeMenuItems({
	node,
	sample,
	test,
}: {
	node: FlowNode;
	sample: NodeSample | undefined;
	test: TestMarksApi;
}) {
	const mark = markOf(test.marks, node.id);
	const outcomes = standInOutcomes(node);
	const problem = pinProblem(node, sample);
	return (
		<>
			<ContextMenuGroup>
				<ContextMenuLabel className="truncate font-mono">
					{node.id}
				</ContextMenuLabel>
			</ContextMenuGroup>
			<ContextMenuSeparator />
			{!standsIn(node) ? (
				<ContextMenuGroup>
					<ContextMenuLabel className="font-normal">
						A test run always runs this node.
					</ContextMenuLabel>
				</ContextMenuGroup>
			) : (
				<ContextMenuGroup>
					{mark?.kind === "pinned" ? (
						<ContextMenuItem onClick={() => test.unmark(node.id)}>
							<PinOffIcon aria-hidden="true" />
							Unpin output
						</ContextMenuItem>
					) : (
						<ContextMenuItem
							disabled={problem !== null}
							onClick={() => {
								if (sample)
									test.pin(node.id, {
										runId: sample.runId,
										stepId: sample.stepId,
									});
							}}
						>
							<PinIcon aria-hidden="true" />
							<span className="flex flex-col">
								Pin output
								{problem ? (
									<span className="text-xs text-muted-foreground">
										{problem}
									</span>
								) : null}
							</span>
						</ContextMenuItem>
					)}
					<ContextMenuSub>
						<ContextMenuSubTrigger disabled={outcomes.length === 0}>
							<SkipForwardIcon aria-hidden="true" />
							Skip with outcome
						</ContextMenuSubTrigger>
						<ContextMenuSubContent className="w-48">
							<ContextMenuRadioGroup
								value={mark?.kind === "skipped" ? mark.outcome : ""}
								onValueChange={(outcome: string) => test.skip(node.id, outcome)}
							>
								{outcomes.map((outcome) => (
									<ContextMenuRadioItem
										key={outcome}
										value={outcome}
										className="font-mono"
									>
										{outcomeLabel(outcome)}
									</ContextMenuRadioItem>
								))}
							</ContextMenuRadioGroup>
						</ContextMenuSubContent>
					</ContextMenuSub>
					{mark?.kind === "skipped" ? (
						<ContextMenuItem onClick={() => test.unmark(node.id)}>
							<SkipForwardIcon aria-hidden="true" />
							Stop skipping
						</ContextMenuItem>
					) : null}
				</ContextMenuGroup>
			)}
		</>
	);
}
