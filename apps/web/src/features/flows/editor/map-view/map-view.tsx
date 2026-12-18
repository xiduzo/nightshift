import { type FlowRoutes, formatDay } from "@nightshift/client";
import { type Flow, type FlowNode, NODE_FAMILY } from "@nightshift/flows";
import { Button } from "@nightshift/ui/components/button";
import { cn } from "@nightshift/ui/lib/utils";
import { XIcon } from "lucide-react";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { GradeTile } from "../../assistant";
import { type MetroBuilder, MetroMap } from "../../metro";
import { FAMILY_TILE, nodeMeta } from "../../node-kinds";
import {
	type LookAction,
	RouteLegend,
	RunsPanel,
	useFlowRoutes,
	worthALook,
} from "../../routes";
import { NodeSentence, type PartEdit, useNodeEnergy } from "../sentence";

export function MapView({
	projectId,
	name,
	flow,
	selected,
	onSelect,
	builder,
	edit,
	onLook,
	onClose,
}: {
	projectId: string;
	name: string;
	flow: Flow;
	selected: FlowNode | null;
	onSelect: (nodeId: string) => void;
	builder: MetroBuilder | undefined;
	edit: ((nodeId: string) => PartEdit) | undefined;
	onLook: LookAction;
	onClose: () => void;
}) {
	const panel = useRef<HTMLElement>(null);
	const panelHeight = useHeight(panel);
	const last = useRef(selected);
	if (selected) last.current = selected;
	const shown = selected ?? last.current;
	const open = selected !== null;
	const { routes, traffic, loading } = useFlowRoutes(projectId, name);
	const looks = useMemo(
		() => (routes ? worthALook(flow, routes) : []),
		[flow, routes],
	);
	const energyOf = useNodeEnergy(projectId);
	const marks = useMemo(
		() =>
			new Map(
				flow.nodes.flatMap((node) => {
					const energy = energyOf(node);
					return energy
						? [
								[
									node.id,
									<GradeTile key={node.id} grade={energy.grade} />,
								] as const,
							]
						: [];
				}),
			),
		[flow.nodes, energyOf],
	);
	const lookKeys = useMemo(
		() => new Set(looks.map((look) => `${look.kind}:${look.nodeId}`)),
		[looks],
	);
	return (
		<div className="grid h-full min-h-0 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_26rem]">
			<div className="relative h-full min-h-0 overflow-hidden">
				<MetroMap
					flow={flow}
					traffic={traffic}
					period={routes ? periodOf(routes) : undefined}
					corner={
						routes && traffic ? (
							<RouteLegend flow={flow} routes={routes} onSelect={onSelect} />
						) : undefined
					}
					selected={selected?.id ?? null}
					onSelect={onSelect}
					builder={builder}
					cover={open ? panelHeight : 0}
					marks={marks}
				/>
				<section
					ref={panel}
					aria-label={shown ? `Settings of ${stationName(shown)}` : undefined}
					aria-hidden={!open}
					inert={!open}
					className={cn(
						"absolute inset-x-0 bottom-0 z-10 flex h-[58%] min-h-0 flex-col border-t bg-background shadow-[0_-8px_24px_-12px_rgb(0_0_0/0.4)] transition-transform duration-500 ease-[cubic-bezier(0.65,0,0.35,1)] will-change-transform motion-reduce:transition-none",
						open ? "translate-y-0" : "translate-y-full",
					)}
				>
					{shown ? (
						<>
							<StationHeading node={shown} routes={routes} onClose={onClose} />
							<NodeSentence
								key={shown.id}
								projectId={projectId}
								flowName={name}
								node={shown}
								flow={flow}
								routes={routes}
								looks={lookKeys}
								edit={open ? edit?.(shown.id) : undefined}
							/>
						</>
					) : null}
				</section>
			</div>
			<aside className="hidden min-h-0 overflow-y-auto border-l lg:block">
				<RunsPanel
					flow={flow}
					routes={routes}
					loading={loading}
					looks={looks}
					onLook={onLook}
				/>
			</aside>
		</div>
	);
}

function stationName(node: FlowNode): string {
	return node.label?.trim() || node.id;
}

function useHeight(ref: RefObject<HTMLElement | null>): number {
	const [height, setHeight] = useState(0);
	useEffect(() => {
		const element = ref.current;
		if (!element) return;
		const observer = new ResizeObserver(([entry]) =>
			setHeight(entry?.contentRect.height ?? 0),
		);
		observer.observe(element);
		return () => observer.disconnect();
	}, [ref]);
	return height;
}

function StationHeading({
	node,
	routes,
	onClose,
}: {
	node: FlowNode;
	routes: FlowRoutes | undefined;
	onClose: () => void;
}) {
	const meta = nodeMeta(node);
	const Icon = meta.icon;
	const facts = routes?.stations[node.id];
	const visits = facts
		? `${facts.visits} ${facts.visits === 1 ? "visit" : "visits"} in ${facts.runs} ${facts.runs === 1 ? "run" : "runs"}`
		: null;
	return (
		<div className="flex items-center gap-3 px-6 pt-5 pb-3">
			<span
				className={cn(
					"flex size-9 items-center justify-center rounded-md",
					FAMILY_TILE[NODE_FAMILY[node.type]],
				)}
			>
				<Icon className="size-4" aria-hidden="true" />
			</span>
			<div className="flex flex-col">
				<h2 className="font-medium">{stationName(node)}</h2>
				<p className="text-sm text-muted-foreground">
					{visits ? `${meta.label} · ${visits}` : meta.label}
				</p>
			</div>
			<Button
				variant="ghost"
				size="icon-sm"
				className="ml-auto"
				aria-label="Close"
				onClick={onClose}
			>
				<XIcon />
			</Button>
		</div>
	);
}

function periodOf(routes: FlowRoutes): string | undefined {
	if (routes.from === null || routes.to === null) return undefined;
	const from = formatDay(routes.from);
	const to = formatDay(routes.to);
	return from === to ? from : `${from} – ${to}`;
}
