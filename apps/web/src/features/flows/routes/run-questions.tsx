import {
	type FlowChanges,
	type FlowRoutes,
	formatWh,
} from "@nightshift/client";
import type { Flow, FlowNode } from "@nightshift/flows";
import {
	type ChartConfig,
	ChartContainer,
	ChartTooltip,
	ChartTooltipContent,
} from "@nightshift/ui/components/chart";
import {
	Item,
	ItemContent,
	ItemDescription,
	ItemFooter,
	ItemMedia,
	ItemTitle,
} from "@nightshift/ui/components/item";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nightshift/ui/components/tooltip";
import { cn } from "@nightshift/ui/lib/utils";
import { HandIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Bar, BarChart, XAxis } from "recharts";
import { formatCost, formatSpan } from "@/shared/format";
import { OUTCOME_COLOR_STYLE } from "../outcomes";
import { isGate, USUAL_RUNS } from "./answers";
import { type HandleContext, HandleList } from "./handle-list";
import type { Handle } from "./handles";
import { median, nameOf, topSpend } from "./route-facts";
import { Caption, StationBars } from "./station-bars";

const FAILED = OUTCOME_COLOR_STYLE.red.color;
const DONE = OUTCOME_COLOR_STYLE.green.color;
const QUIET = "var(--muted-foreground)";
const YOU = "var(--status-waiting)";
const WORK = "var(--foreground)";

type Part = { key: string; label: string; count: number; color: string };

export function Question({
	title,
	answer,
	handles,
	context,
	children,
}: {
	title: string;
	answer: string;
	handles: readonly Handle[];
	context: HandleContext;
	children?: ReactNode;
}) {
	return (
		<section className="flex flex-col gap-4">
			<div className="flex flex-col gap-1">
				<h2 className="font-medium">{title}</h2>
				<p className="text-sm text-muted-foreground">{answer}</p>
			</div>
			{children}
			<HandleList handles={handles} context={context} />
		</section>
	);
}

export function WorkEvidence({
	flow,
	routes,
	onSelect,
}: {
	flow: Flow;
	routes: FlowRoutes;
	onSelect: (nodeId: string) => void;
}) {
	const top = Math.max(0, ...routes.stops.map((stop) => stop.count));
	const stops = routes.stops.flatMap((stop) => {
		const node = flow.nodes.find((one) => one.id === stop.nodeId);
		return node
			? [
					{
						nodeId: node.id,
						name: nameOf(node),
						share: top > 0 ? stop.count / top : 0,
						value: String(stop.count),
					},
				]
			: [];
	});
	return (
		<>
			<SplitBar title="How runs end" parts={endParts(flow, routes)} />
			<StationBars
				title="Where failed runs stop"
				rows={stops.slice(0, 3)}
				onSelect={onSelect}
			/>
		</>
	);
}

function endColor(node: FlowNode | undefined, status: string): string {
	if (node?.type !== "end") return status === "failed" ? FAILED : QUIET;
	if (node.status === "done") return DONE;
	if (node.status === "failed") return FAILED;
	return QUIET;
}

function endParts(flow: Flow, routes: FlowRoutes): Part[] {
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
			color: endColor(node, end.status),
		};
	});
}

function SplitBar({
	title,
	parts,
	unit = "runs",
	format = String,
}: {
	title: string;
	parts: readonly Part[];
	unit?: string;
	format?: (count: number) => string;
}) {
	const total = parts.reduce((sum, part) => sum + part.count, 0);
	if (total === 0) return null;
	return (
		<div className="flex flex-col gap-2">
			<Caption>{title}</Caption>
			<div className="flex h-2.5 gap-0.5 overflow-hidden rounded-sm">
				{parts.map((part) => (
					<Tooltip key={part.key}>
						<TooltipTrigger
							render={<span />}
							className="h-full"
							style={{
								width: `${(part.count / total) * 100}%`,
								background: part.color,
							}}
						/>
						<TooltipContent>
							{part.label}: {format(part.count)}
							{unit ? ` of ${format(total)} ${unit}` : ""}
						</TooltipContent>
					</Tooltip>
				))}
			</div>
			<div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
				{parts.map((part) => (
					<span key={part.key} className="flex items-center gap-1.5">
						<span
							className="size-1.5 rounded-full"
							style={{ background: part.color }}
						/>
						{part.label}
						<span className="text-muted-foreground tabular-nums">
							{format(part.count)}
						</span>
					</span>
				))}
			</div>
		</div>
	);
}

export function CostEvidence({
	flow,
	routes,
	onSelect,
}: {
	flow: Flow;
	routes: FlowRoutes;
	onSelect: (nodeId: string) => void;
}) {
	const money = topSpend(flow, routes).map((row) => {
		const usual = median(routes.stations[row.nodeId]?.ms ?? []);
		return {
			nodeId: row.nodeId,
			name: row.name,
			share: row.share,
			value: formatCost(row.value),
			...(usual === null ? {} : { detail: formatSpan(usual) }),
		};
	});
	return (
		<>
			<div className="grid grid-cols-3 gap-3">
				<Tile
					value={formatCost(routes.costUsd / routes.runs)}
					label="per run"
				/>
				{routes.energyWh !== null ? (
					<Tile
						value={`≈ ${formatWh(routes.energyWh)}`}
						label="per run"
						className="text-outcome-amber"
					/>
				) : null}
				{routes.cleaner ? (
					<Tile
						value={`${routes.cleaner.in} of ${routes.cleaner.of}`}
						label="in cleaner hours"
						className="text-status-finished"
					/>
				) : null}
			</div>
			{routes.runs >= USUAL_RUNS ? (
				<StartsByHour routes={routes} />
			) : (
				<p className="text-xs text-muted-foreground">
					Starts by hour show after {USUAL_RUNS} runs.
				</p>
			)}
			<StationBars
				title="Where the money goes"
				rows={money}
				onSelect={onSelect}
			/>
		</>
	);
}

function Tile({
	value,
	label,
	className,
}: {
	value: string;
	label: string;
	className?: string;
}) {
	return (
		<div className="flex flex-col">
			<span className={cn("text-xl font-medium tabular-nums", className)}>
				{value}
			</span>
			<span className="text-xs text-muted-foreground">{label}</span>
		</div>
	);
}

const STARTS_CHART = {
	cleaner: { label: "In a cleaner hour", color: "var(--status-finished)" },
	other: { label: "Other hours", color: "var(--muted-foreground)" },
} satisfies ChartConfig;

function StartsByHour({ routes }: { routes: FlowRoutes }) {
	const data = routes.startsByHour.map((count, hour) => {
		const cleaner = routes.cleanerByHour[hour] ?? 0;
		return {
			hour: String(hour).padStart(2, "0"),
			cleaner,
			other: count - cleaner,
		};
	});
	return (
		<div className="flex flex-col gap-2">
			<Caption>Starts by hour</Caption>
			<ChartContainer config={STARTS_CHART} className="aspect-auto h-20 w-full">
				<BarChart data={data} margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
					<XAxis
						dataKey="hour"
						tickLine={false}
						axisLine={false}
						interval={5}
						className="font-mono"
					/>
					<ChartTooltip cursor={false} content={<ChartTooltipContent />} />
					<Bar dataKey="cleaner" stackId="hour" fill="var(--color-cleaner)" />
					<Bar
						dataKey="other"
						stackId="hour"
						fill="var(--color-other)"
						radius={[1, 1, 0, 0]}
					/>
				</BarChart>
			</ChartContainer>
		</div>
	);
}

export function YouEvidence({
	flow,
	routes,
	changes,
	onSelect,
}: {
	flow: Flow;
	routes: FlowRoutes;
	changes: FlowChanges | undefined;
	onSelect: (nodeId: string) => void;
}) {
	const after = changes?.days.after;
	const gates = flow.nodes.filter(
		(node) => isGate(node) && (routes.stations[node.id]?.visits ?? 0) > 0,
	);
	return (
		<>
			{after && after.waitMs > 0 && after.workMs !== null ? (
				<SplitBar
					title="Where an average run's time goes"
					unit=""
					format={formatSpan}
					parts={[
						{
							key: "work",
							label: "Working",
							count: after.workMs,
							color: WORK,
						},
						{
							key: "wait",
							label: "Waiting for you",
							count: after.waitMs,
							color: YOU,
						},
					]}
				/>
			) : null}
			{gates.map((gate) => (
				<GateRow
					key={gate.id}
					gate={gate}
					routes={routes}
					onSelect={onSelect}
				/>
			))}
		</>
	);
}

const ANSWER_COLORS = [YOU, DONE, QUIET, FAILED] as const;

function GateRow({
	gate,
	routes,
	onSelect,
}: {
	gate: FlowNode;
	routes: FlowRoutes;
	onSelect: (nodeId: string) => void;
}) {
	const facts = routes.stations[gate.id];
	if (!facts) return null;
	const usual = median(facts.ms);
	const answers = Object.entries(facts.outcomes)
		.sort((a, b) => b[1] - a[1])
		.map(([answer, count], index) => ({
			key: answer,
			label: answer,
			count,
			color: ANSWER_COLORS[index % ANSWER_COLORS.length] as string,
		}));
	return (
		<Item
			variant="muted"
			size="sm"
			render={<button type="button" onClick={() => onSelect(gate.id)} />}
		>
			<ItemMedia variant="icon">
				<HandIcon className="text-status-waiting" />
			</ItemMedia>
			<ItemContent className="min-w-0">
				<ItemTitle>{nameOf(gate)}</ItemTitle>
				<ItemDescription className="text-xs">
					{facts.visits === 1 ? "1 visit" : `${facts.visits} visits`} in{" "}
					{facts.runs === 1 ? "1 run" : `${facts.runs} runs`}
				</ItemDescription>
			</ItemContent>
			{usual !== null ? (
				<div className="flex flex-col items-end text-xs">
					<span className="font-medium text-status-waiting tabular-nums">
						{formatSpan(usual)}
					</span>
					<span className="text-muted-foreground">usual wait</span>
				</div>
			) : null}
			{answers.length > 0 ? (
				<ItemFooter className="flex-col items-stretch gap-1.5">
					<div className="flex h-1.5 gap-0.5 overflow-hidden rounded-sm">
						{answers.map((answer) => (
							<span
								key={answer.key}
								className="h-full"
								style={{
									width: `${(answer.count / facts.visits) * 100}%`,
									background: answer.color,
								}}
							/>
						))}
					</div>
					<span className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
						{answers.map((answer) => (
							<span key={answer.key} className="flex items-center gap-1.5">
								<span
									className="size-1.5 rounded-full"
									style={{ background: answer.color }}
								/>
								{answer.label} {answer.count}
							</span>
						))}
					</span>
				</ItemFooter>
			) : null}
		</Item>
	);
}
