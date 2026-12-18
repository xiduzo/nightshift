import { type FlowRoutes, formatDay } from "@nightshift/client";
import { type Flow, type FlowNode, NODE_FAMILY } from "@nightshift/flows";
import { cn } from "@nightshift/ui/lib/utils";
import type { ReactNode } from "react";
import { FAMILY_TILE, nodeMeta } from "../canvas";
import { type MetroBuilder, MetroMap } from "../metro";
import {
	type LookAction,
	RouteLegend,
	RunsPanel,
	useFlowRoutes,
} from "../routes";

export function MapView({
	projectId,
	name,
	flow,
	selected,
	onSelect,
	builder,
	settings,
	onLook,
}: {
	projectId: string;
	name: string;
	flow: Flow;
	selected: FlowNode | null;
	onSelect: (nodeId: string) => void;
	builder: MetroBuilder | undefined;
	settings: ReactNode;
	onLook: LookAction;
}) {
	const { routes, traffic, loading } = useFlowRoutes(projectId, name);
	return (
		<div className="grid h-full min-h-0 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_26rem]">
			<div className="flex min-h-0 flex-col">
				<div className={cn("min-h-[22rem]", selected ? "flex-[3]" : "flex-1")}>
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
					/>
				</div>
				{selected ? (
					<section
						aria-label={`Settings of ${stationName(selected)}`}
						className="flex min-h-0 flex-[2] flex-col border-t"
					>
						<StationHeading node={selected} routes={routes} />
						<div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">
							{settings}
						</div>
					</section>
				) : null}
			</div>
			<aside className="hidden min-h-0 overflow-y-auto border-l lg:block">
				<RunsPanel
					flow={flow}
					routes={routes}
					loading={loading}
					onLook={onLook}
				/>
			</aside>
		</div>
	);
}

function stationName(node: FlowNode): string {
	return node.label?.trim() || node.id;
}

function StationHeading({
	node,
	routes,
}: {
	node: FlowNode;
	routes: FlowRoutes | undefined;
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
		</div>
	);
}

function periodOf(routes: FlowRoutes): string | undefined {
	if (routes.from === null || routes.to === null) return undefined;
	const from = formatDay(routes.from);
	const to = formatDay(routes.to);
	return from === to ? from : `${from} – ${to}`;
}
