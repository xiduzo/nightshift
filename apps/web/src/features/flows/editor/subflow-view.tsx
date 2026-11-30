import { type Flow, isKitName, kitFlow } from "@nightshift/flows";
import { Badge } from "@nightshift/ui/components/badge";
import {
	Breadcrumb,
	BreadcrumbItem,
	BreadcrumbLink,
	BreadcrumbList,
	BreadcrumbPage,
	BreadcrumbSeparator,
} from "@nightshift/ui/components/breadcrumb";
import { Button } from "@nightshift/ui/components/button";
import { Card, CardContent } from "@nightshift/ui/components/card";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@nightshift/ui/components/empty";
import { Kbd } from "@nightshift/ui/components/kbd";
import { Spinner } from "@nightshift/ui/components/spinner";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nightshift/ui/components/tooltip";
import { cn } from "@nightshift/ui/lib/utils";
import {
	Background,
	BackgroundVariant,
	ReactFlow,
	ReactFlowProvider,
	useNodesInitialized,
	useReactFlow,
} from "@xyflow/react";
import {
	ArrowUpIcon,
	EyeIcon,
	FileWarningIcon,
	RepeatIcon,
	SearchXIcon,
	SquarePenIcon,
} from "lucide-react";
import {
	Fragment,
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useState,
} from "react";
import type { FlowCanvasNode } from "../canvas";
import {
	CanvasControls,
	type CanvasNode,
	canvasEdges,
	canvasNodeTypes,
	EnterSubflowContext,
	edgeTypes,
	type FlowCanvasEdge,
	OpenSectionBar,
	OutcomeMarkers,
	readSubflowKey,
	SectionActionsContext,
	SectionZoom,
	type SubflowStack,
	type SubflowViewport,
	subflowContent,
	subflowCrumbs,
	useMeasured,
	useOpenSection,
	useSectionCanvas,
} from "../canvas";

const FIT = { maxZoom: 1, padding: 0.15 } as const;

export function SubflowView({
	rootFlow,
	stack,
	flows,
	onEnter,
	onGoTo,
	onEdit,
	className,
}: {
	rootFlow: string;
	stack: SubflowStack;
	flows: Readonly<Record<string, Flow | null>> | undefined;
	onEnter: (nodeId: string, flow: string, viewport: SubflowViewport) => void;
	onGoTo: (depth: number) => void;
	onEdit: (flow: string) => void;
	className?: string;
}) {
	const current = stack.at(-1);
	const content = subflowContent(rootFlow, stack, flows, kitFlow);
	const kit = current ? isKitName(current.flow) : false;
	if (!current || !content) return null;
	const depth = stack.length;
	const above = stack.at(-2)?.flow ?? rootFlow;
	const goUp = () => onGoTo(depth - 1);

	return (
		<div className={cn("absolute inset-0 bg-background", className)}>
			<div className="absolute inset-0 bg-muted/40 dark:bg-muted/20">
				{content.kind === "flow" ? (
					<ReactFlowProvider key={`${depth}:${current.flow}`}>
						<ReadOnlyCanvas
							flow={content.flow}
							name={current.flow}
							viewport={current.viewport}
							onEnter={onEnter}
						/>
					</ReactFlowProvider>
				) : content.kind === "loading" ? (
					<div className="flex size-full items-center justify-center">
						<Spinner className="size-6 text-muted-foreground" />
						<span className="sr-only">Loading {current.flow}</span>
					</div>
				) : (
					<SubflowProblem
						kind={content.kind}
						flow={current.flow}
						nodeId={current.nodeId}
						above={above}
						onGoUp={goUp}
						onEdit={onEdit}
					/>
				)}
			</div>

			<Card
				size="sm"
				className="absolute top-3 left-3 max-w-[calc(100%-1.5rem)] gap-2 px-3 py-2 shadow-sm"
			>
				<SubflowBreadcrumb rootFlow={rootFlow} stack={stack} onGoTo={onGoTo} />
				<div className="flex flex-wrap items-center gap-1.5">
					<Badge variant="outline" className="text-muted-foreground">
						<EyeIcon aria-hidden="true" />
						{kit ? "Kit, read only" : "Read only"}
					</Badge>
					<Tooltip>
						<TooltipTrigger
							render={<Button variant="ghost" size="xs" onClick={goUp} />}
						>
							<ArrowUpIcon data-icon="inline-start" />
							Go up
						</TooltipTrigger>
						<TooltipContent side="bottom">
							Back to {above}
							<Kbd>U</Kbd>
						</TooltipContent>
					</Tooltip>
					{!kit && (content.kind === "flow" || content.kind === "invalid") ? (
						<Button
							variant="outline"
							size="xs"
							onClick={() => onEdit(current.flow)}
						>
							<SquarePenIcon data-icon="inline-start" />
							Edit {current.flow}
						</Button>
					) : null}
				</div>
			</Card>
		</div>
	);
}

function SubflowBreadcrumb({
	rootFlow,
	stack,
	onGoTo,
}: {
	rootFlow: string;
	stack: SubflowStack;
	onGoTo: (depth: number) => void;
}) {
	const crumbs = subflowCrumbs(rootFlow, stack);
	return (
		<Breadcrumb aria-label="Where in the flow" className="min-w-0">
			<BreadcrumbList className="flex-nowrap gap-1 text-xs sm:gap-1.5">
				{crumbs.map((crumb, index) => {
					const last = index === crumbs.length - 1;
					const label =
						crumb.nodeId === null ? (
							<span className="font-mono">{crumb.flow}</span>
						) : (
							<>
								<span className="font-mono text-muted-foreground">
									{crumb.nodeId} ·
								</span>{" "}
								<span className="font-mono">{crumb.flow}</span>
							</>
						);
					return (
						<Fragment key={crumb.depth}>
							{index > 0 ? <BreadcrumbSeparator /> : null}
							<BreadcrumbItem className={last ? "min-w-0" : "shrink-0"}>
								{last ? (
									<BreadcrumbPage
										aria-current="location"
										className="truncate font-normal"
									>
										{label}
									</BreadcrumbPage>
								) : (
									<BreadcrumbLink
										render={
											<button
												type="button"
												className="rounded-sm font-normal outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
												onClick={() => onGoTo(crumb.depth)}
											/>
										}
									>
										{label}
									</BreadcrumbLink>
								)}
							</BreadcrumbItem>
						</Fragment>
					);
				})}
			</BreadcrumbList>
		</Breadcrumb>
	);
}

const PROBLEM = {
	missing: {
		icon: SearchXIcon,
		title: (flow: ReactNode) => <>{flow} is not in this project</>,
		description: (_flow: string, nodeId: string, above: string) =>
			`The Subflow ${nodeId} runs a flow that does not exist. Go up to ${above} and pick another flow.`,
	},
	invalid: {
		icon: FileWarningIcon,
		title: (flow: ReactNode) => <>{flow} is not valid</>,
		description: (flow: string) =>
			`Night Shift cannot show this flow. Edit ${flow} to see its problems and fix them.`,
	},
	cycle: {
		icon: RepeatIcon,
		title: (flow: ReactNode) => <>{flow} is already open above</>,
		description: (_flow: string, nodeId: string, above: string) =>
			`The Subflow ${nodeId} runs a flow that contains it. A flow cannot contain itself. Pick another flow in ${above}.`,
	},
} as const;

function SubflowProblem({
	kind,
	flow,
	nodeId,
	above,
	onGoUp,
	onEdit,
}: {
	kind: keyof typeof PROBLEM;
	flow: string;
	nodeId: string;
	above: string;
	onGoUp: () => void;
	onEdit: (flow: string) => void;
}) {
	const problem = PROBLEM[kind];
	const Icon = problem.icon;
	return (
		<div className="flex size-full items-center justify-center p-4">
			<Card className="w-full max-w-md">
				<CardContent>
					<Empty>
						<EmptyHeader>
							<EmptyMedia variant="icon">
								<Icon />
							</EmptyMedia>
							<EmptyTitle className="wrap-anywhere">
								{problem.title(<span className="font-mono">{flow}</span>)}
							</EmptyTitle>
							<EmptyDescription>
								{problem.description(flow, nodeId, above)}
							</EmptyDescription>
						</EmptyHeader>
						<EmptyContent>
							<div className="flex flex-wrap justify-center gap-2">
								<Button variant="outline" onClick={onGoUp}>
									<ArrowUpIcon data-icon="inline-start" />
									Go up
								</Button>
								{kind === "invalid" ? (
									<Button onClick={() => onEdit(flow)}>
										<SquarePenIcon data-icon="inline-start" />
										Edit {flow}
									</Button>
								) : null}
							</div>
						</EmptyContent>
					</Empty>
				</CardContent>
			</Card>
		</div>
	);
}

function ReadOnlyCanvas({
	flow,
	name,
	viewport,
	onEnter,
}: {
	flow: Flow;
	name: string;
	viewport: SubflowViewport | undefined;
	onEnter: (nodeId: string, flow: string, viewport: SubflowViewport) => void;
}) {
	const [measured, applyDimensions] = useMeasured();
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const { getViewport, fitView } = useReactFlow();

	const enter = useCallback(
		(nodeId: string, calledFlow: string) => {
			if (calledFlow === "") return;
			onEnter(nodeId, calledFlow, getViewport());
		},
		[onEnter, getViewport],
	);

	const initialized = useNodesInitialized();
	const [fitted, setFitted] = useState(viewport !== undefined);
	useEffect(() => {
		if (!initialized || fitted) return;
		setFitted(true);
		const frame = requestAnimationFrame(() => void fitView(FIT));
		return () => cancelAnimationFrame(frame);
	}, [initialized, fitted, fitView]);

	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (readSubflowKey(event) !== "in") return;
			const node = flow.nodes.find((candidate) => candidate.id === selectedId);
			if (node?.type !== "call" || node.flow === "") return;
			event.preventDefault();
			enter(node.id, node.flow);
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [flow.nodes, selectedId, enter]);

	const [openId, setOpenId] = useState<string | null>(null);
	const open = useOpenSection(flow, openId);
	const view = open.view;
	const sections = useSectionCanvas(view, {
		outside: open.section ? { flow, open: open.section.id } : undefined,
		measured,
		editable: false,
	});
	const sectionActions = useMemo(() => ({ open: setOpenId }), []);

	const nodes = useMemo<CanvasNode[]>(
		() => [
			...view.nodes.flatMap((node): FlowCanvasNode[] =>
				sections.hidden.has(node.id)
					? []
					: [
							{
								id: node.id,
								type: node.type,
								position: node.position,
								measured: measured[node.id],
								selected: node.id === selectedId,
								draggable: false,
								connectable: false,
								deletable: false,
								data: { node, isStart: view.start === node.id, issues: [] },
							},
						],
			),
			...sections.boxes,
		],
		[view.nodes, view.start, measured, selectedId, sections],
	);

	const edges = useMemo<FlowCanvasEdge[]>(
		() =>
			canvasEdges(flow, sections.groups, {
				boxes: sections.boxPositions,
			}).map((edge) => ({
				...edge,
				selectable: false,
				focusable: false,
				deletable: false,
			})),
		[flow, sections.groups, sections.boxPositions],
	);

	return (
		<EnterSubflowContext.Provider value={enter}>
			<SectionActionsContext.Provider value={sectionActions}>
				<OutcomeMarkers />
				<ReactFlow<CanvasNode, FlowCanvasEdge>
					nodes={nodes}
					edges={edges}
					nodeTypes={canvasNodeTypes}
					edgeTypes={edgeTypes}
					onNodesChange={applyDimensions}
					onNodeClick={(_, node) => setSelectedId(node.id)}
					onNodeDoubleClick={(_, canvasNode) => {
						if (canvasNode.type === "sectionBox") {
							setOpenId(canvasNode.data.section.id);
							return;
						}
						if (canvasNode.type === "outside") return;
						const { node } = canvasNode.data;
						if (node.type === "call") enter(node.id, node.flow);
					}}
					onPaneClick={() => setSelectedId(null)}
					nodesDraggable={false}
					nodesConnectable={false}
					edgesFocusable={false}
					deleteKeyCode={null}
					selectionKeyCode={null}
					multiSelectionKeyCode={null}
					zoomOnDoubleClick={false}
					fitView={viewport === undefined}
					fitViewOptions={FIT}
					defaultViewport={viewport}
					minZoom={0.2}
					className="[--xy-background-color:transparent]"
					aria-label={`Flow ${name}, read only`}
				>
					<Background
						variant={BackgroundVariant.Dots}
						gap={16}
						size={1.25}
						color="color-mix(in oklch, var(--foreground) 16%, transparent)"
					/>
					<CanvasControls />
					<SectionZoom
						flow={flow}
						measured={measured}
						open={open.section?.id ?? null}
						onOpen={setOpenId}
						onClose={() => setOpenId(open.up)}
						fit={FIT}
					/>
					{open.section ? (
						<OpenSectionBar
							path={open.path}
							flowLabel={name}
							onOpen={setOpenId}
						/>
					) : null}
				</ReactFlow>
			</SectionActionsContext.Provider>
		</EnterSubflowContext.Provider>
	);
}
