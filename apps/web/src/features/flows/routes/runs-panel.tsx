import type { FlowRoutes } from "@nightshift/client";
import type { Flow, FlowNode } from "@nightshift/flows";
import { Button } from "@nightshift/ui/components/button";
import {
	type ChartConfig,
	ChartContainer,
	ChartTooltip,
	ChartTooltipContent,
} from "@nightshift/ui/components/chart";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@nightshift/ui/components/empty";
import {
	Item,
	ItemActions,
	ItemContent,
	ItemDescription,
	ItemGroup,
	ItemMedia,
	ItemTitle,
} from "@nightshift/ui/components/item";
import { Skeleton } from "@nightshift/ui/components/skeleton";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nightshift/ui/components/tooltip";
import { CircleAlertIcon } from "lucide-react";
import { Bar, BarChart, XAxis } from "recharts";
import { formatCost, formatSpan } from "@/shared/format";
import { OUTCOME_COLOR_STYLE } from "../canvas";
import { nameOf } from "./route-facts";
import { type WorthALook, worthALook } from "./worth-a-look";

export type LookAction = (look: WorthALook) => void;

export function RunsPanel({
	flow,
	routes,
	loading,
	onLook,
}: {
	flow: Flow;
	routes: FlowRoutes | undefined;
	loading: boolean;
	onLook: LookAction;
}) {
	if (loading) return <PanelSkeleton />;
	if (!routes || routes.runs === 0)
		return (
			<Empty>
				<EmptyHeader>
					<EmptyTitle>No runs yet</EmptyTitle>
					<EmptyDescription>
						Run the flow. Its numbers show here and on the map.
					</EmptyDescription>
				</EmptyHeader>
			</Empty>
		);
	const looks = worthALook(flow, routes);
	return (
		<div className="flex flex-col gap-8 p-6">
			<section className="flex flex-col gap-4">
				<h2 className="font-medium">
					{routes.runs === 1 ? "The last run" : `All ${routes.runs} runs`}
				</h2>
				<div className="grid grid-cols-3 gap-3">
					<Stat
						value={
							routes.averageMs === null ? "–" : formatSpan(routes.averageMs)
						}
						label="average run"
					/>
					<Stat
						value={
							routes.longestMs === null ? "–" : formatSpan(routes.longestMs)
						}
						label="longest run"
					/>
					<Stat value={formatCost(routes.costUsd)} label="spent in total" />
				</div>
				<RunEnds flow={flow} routes={routes} />
				<StartsByHour starts={routes.startsByHour} />
			</section>
			{looks.length > 0 ? (
				<section className="flex flex-col gap-3">
					<h2 className="font-medium">Worth a look</h2>
					<ItemGroup className="gap-2">
						{looks.map((look) => (
							<Item key={`${look.kind}:${look.nodeId}`} variant="outline">
								<ItemMedia variant="icon">
									<CircleAlertIcon className="text-outcome-orange" />
								</ItemMedia>
								<ItemContent>
									<ItemTitle>{look.title}</ItemTitle>
									<ItemDescription>{look.text}</ItemDescription>
								</ItemContent>
								<ItemActions>
									<Button
										variant="outline"
										size="sm"
										onClick={() => onLook(look)}
									>
										{look.action}
									</Button>
								</ItemActions>
							</Item>
						))}
					</ItemGroup>
				</section>
			) : null}
		</div>
	);
}

function Stat({ value, label }: { value: string; label: string }) {
	return (
		<div className="flex flex-col">
			<span className="text-xl font-medium tabular-nums">{value}</span>
			<span className="text-xs text-muted-foreground">{label}</span>
		</div>
	);
}

function Heading({ children }: { children: string }) {
	return (
		<h3 className="font-mono text-xs tracking-wider text-muted-foreground uppercase">
			{children}
		</h3>
	);
}

type End = { key: string; label: string; count: number; color: string };

const FAILED = OUTCOME_COLOR_STYLE.red.color;
const DONE = OUTCOME_COLOR_STYLE.green.color;
const QUIET = "var(--muted-foreground)";

function endColor(node: FlowNode | undefined): string {
	if (node?.type !== "end") return FAILED;
	if (node.status === "done") return DONE;
	if (node.status === "failed") return FAILED;
	return QUIET;
}

function endsOf(flow: Flow, routes: FlowRoutes): End[] {
	return routes.ends.map((end) => {
		const node = flow.nodes.find((candidate) => candidate.id === end.nodeId);
		const label = node
			? nameOf(node)
			: end.status === "failed"
				? "Failed"
				: end.status === "stopped"
					? "Stopped"
					: "Other end";
		return {
			key: `${end.nodeId ?? ""}:${end.status}`,
			label,
			count: end.count,
			color: node ? endColor(node) : end.status === "failed" ? FAILED : QUIET,
		};
	});
}

function RunEnds({ flow, routes }: { flow: Flow; routes: FlowRoutes }) {
	const ends = endsOf(flow, routes);
	const total = ends.reduce((sum, end) => sum + end.count, 0);
	if (total === 0) return null;
	return (
		<div className="flex flex-col gap-2">
			<Heading>How runs end</Heading>
			<div className="flex h-2.5 gap-0.5 overflow-hidden rounded-sm">
				{ends.map((end) => (
					<Tooltip key={end.key}>
						<TooltipTrigger
							render={<span />}
							className="h-full"
							style={{
								width: `${(end.count / total) * 100}%`,
								background: end.color,
							}}
						/>
						<TooltipContent>
							{end.label}: {end.count} of {total} runs
						</TooltipContent>
					</Tooltip>
				))}
			</div>
			<div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
				{ends.map((end) => (
					<span key={end.key} className="flex items-center gap-1.5">
						<span
							className="size-1.5 rounded-full"
							style={{ background: end.color }}
						/>
						{end.label}
						<span className="text-muted-foreground tabular-nums">
							{end.count}
						</span>
					</span>
				))}
			</div>
		</div>
	);
}

const STARTS_CHART = {
	starts: { label: "Starts", color: "var(--muted-foreground)" },
} satisfies ChartConfig;

function StartsByHour({ starts }: { starts: readonly number[] }) {
	const data = starts.map((count, hour) => ({
		hour: String(hour).padStart(2, "0"),
		starts: count,
	}));
	return (
		<div className="flex flex-col gap-2">
			<Heading>Starts by hour</Heading>
			<ChartContainer config={STARTS_CHART} className="aspect-auto h-20 w-full">
				<BarChart data={data} margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
					<XAxis
						dataKey="hour"
						tickLine={false}
						axisLine={false}
						interval={5}
						className="font-mono"
					/>
					<ChartTooltip
						cursor={false}
						content={<ChartTooltipContent hideIndicator />}
					/>
					<Bar dataKey="starts" fill="var(--color-starts)" radius={1} />
				</BarChart>
			</ChartContainer>
		</div>
	);
}

function PanelSkeleton() {
	return (
		<div className="flex flex-col gap-4 p-6">
			<Skeleton className="h-5 w-32" />
			<Skeleton className="h-12 w-full" />
			<Skeleton className="h-3 w-full" />
			<Skeleton className="h-20 w-full" />
		</div>
	);
}
