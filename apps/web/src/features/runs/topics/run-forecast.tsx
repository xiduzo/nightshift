import type { RunForecast, StatusKey } from "@nightshift/client";
import { cn } from "@nightshift/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import {
	ArrowRightIcon,
	HandIcon,
	type LucideIcon,
	NavigationIcon,
	TimerIcon,
	Undo2Icon,
} from "lucide-react";
import { type ReactNode, useEffect } from "react";
import type { RunDetail, StepSummary } from "@/shared/api";
import {
	formatDateTime,
	formatDuration,
	formatTime,
	useNow,
} from "@/shared/format";
import { LocalTime } from "@/shared/time";
import { runEnergyQueries } from "../queries";
import { STATUS_TONE } from "./status-tone";
import { StepBar } from "./step-bar";

type Route = RunForecast["routes"][number];
type Range = NonNullable<RunForecast["leftMs"]>;
type Basis = RunForecast["basis"];

const MINUTE = 60_000;

function minutes(ms: number): string {
	if (ms < MINUTE) return "<1m";
	const total = Math.round(ms / MINUTE);
	if (total < 60) return `${total}m`;
	return `${Math.floor(total / 60)}h ${String(total % 60).padStart(2, "0")}m`;
}

function rangeWords(range: Range, basis: Basis): string {
	return basis === "usual"
		? `≈ ${minutes(range.median)}`
		: `${minutes(range.min)}–${minutes(range.max)}`;
}

function stepsWords(forecast: RunForecast): string {
	const { stepAt, stepsTotal, basis } = forecast;
	if (stepsTotal === null)
		return `${stepAt} ${stepAt === 1 ? "step" : "steps"}`;
	return `${stepAt} of ${basis === "none" ? "" : "about "}${stepsTotal} steps`;
}

function stepUsual(forecast: RunForecast): string | null {
	const { basis, stepMs, lastStepMs, changed, runs } = forecast;
	if (basis === "none") return "no usual time yet";
	if (basis === "last") {
		return lastStepMs === null ? null : `last time ${minutes(lastStepMs)}`;
	}
	if (!stepMs) return null;
	const before = changed !== null && changed.runsBefore === runs;
	return `usual ${rangeWords(stepMs, basis)}${before ? ", before the change" : ""}`;
}

export function useRunForecast(run: RunDetail, stepCount: number) {
	const forecast = useQuery(
		runEnergyQueries.forecast(run.id, run.endedAt === null),
	);
	const { refetch } = forecast;
	useEffect(() => {
		if (stepCount > 0) void refetch();
	}, [stepCount, refetch]);
	return run.endedAt === null ? (forecast.data ?? null) : null;
}

export function StatusHero({
	run,
	forecast,
	status,
	steps,
	onShowStep,
	children,
}: {
	run: RunDetail;
	forecast: RunForecast;
	status: StatusKey;
	steps: StepSummary[];
	onShowStep: (stepId: string) => void;
	children?: ReactNode;
}) {
	const now = useNow(1000);
	const { basis, leftMs, nodeStartedAt } = forecast;
	const inStep = nodeStartedAt === null ? 0 : now - nodeStartedAt;
	const timed = (basis === "range" || basis === "usual") && leftMs !== null;
	const ready =
		timed && nodeStartedAt !== null
			? {
					min: nodeStartedAt + leftMs.min,
					median: nodeStartedAt + leftMs.median,
					max: nodeStartedAt + leftMs.max,
				}
			: null;
	const late = ready !== null && now > ready.max;

	return (
		<section aria-label="Where the run is" className="flex flex-col gap-3">
			<p className="flex items-baseline gap-2">
				<span
					className={cn(
						"size-2 shrink-0 self-center rounded-full",
						STATUS_TONE[status].dot,
					)}
					aria-hidden="true"
				/>
				<span
					className={cn(
						"min-w-0 truncate font-mono text-lg font-medium",
						STATUS_TONE[status].text,
					)}
				>
					{forecast.nodeId ?? "Starting"}
				</span>
				<span className="ml-auto shrink-0 font-mono text-base font-medium tabular-nums">
					{ready && !late ? (
						<LocalTime at={ready.median}>
							{basis === "usual"
								? `≈ ${formatTime(ready.median)}`
								: `${formatTime(ready.min)}–${formatTime(ready.max)}`}
						</LocalTime>
					) : (
						formatDuration(now - run.createdAt)
					)}
				</span>
				<span className="shrink-0 text-xs text-muted-foreground">
					{ready && !late ? "ready" : "so far"}
				</span>
			</p>
			<StepBar
				steps={steps}
				ahead={
					forecast.stepsTotal === null
						? 0
						: Math.max(0, forecast.stepsTotal - forecast.stepAt)
				}
				live
				onShowStep={onShowStep}
			/>
			<p className="flex h-7 items-center gap-2 text-xs">
				<TimerIcon
					className="size-3.5 shrink-0 text-status-running"
					aria-hidden="true"
				/>
				<span className="min-w-0 truncate tabular-nums">
					<span className="font-mono">{formatDuration(inStep)}</span>
					<span className="text-muted-foreground">
						{" "}
						in this step · {stepsWords(forecast)}
					</span>
				</span>
				<span className="ml-auto shrink-0 text-muted-foreground tabular-nums">
					{stepUsual(forecast)}
				</span>
			</p>
			{children}
			<HistoryNote forecast={forecast} late={late} />
		</section>
	);
}

function HistoryNote({
	forecast,
	late,
}: {
	forecast: RunForecast;
	late: boolean;
}) {
	const { basis, runs, changed } = forecast;
	const text = late
		? "This run takes longer than the earlier runs of this flow."
		: changed !== null
			? null
			: basis === "none"
				? "First run of this flow. Times show after 3 runs."
				: basis === "last"
					? runs === 1
						? "Only 1 earlier run. These are its times, not a guess."
						: `Only ${runs} earlier runs. These are the times of the last one, not a guess.`
					: basis === "range"
						? `From ${runs} earlier runs. The range narrows with more runs.`
						: null;
	if (!text && changed === null) return null;
	return (
		<p
			className={cn(
				"text-xs",
				late || changed !== null
					? "text-status-waiting"
					: "text-muted-foreground",
			)}
		>
			{changed !== null ? (
				<>
					You changed this flow on{" "}
					<LocalTime at={changed.at}>{formatDateTime(changed.at)}</LocalTime>.{" "}
					{changed.runsBefore === runs
						? `These times come from ${runs} ${runs === 1 ? "run" : "runs"} before that.`
						: `${changed.runsBefore} of these ${runs} runs are from before that.`}{" "}
				</>
			) : null}
			{text}
		</p>
	);
}

type Row = {
	key: string;
	icon: LucideIcon;
	waits: boolean;
	label: string;
	lead: string;
	title: string;
	place: string;
	trail: string | null;
	likely: boolean;
};

function routeRow(route: Route, basis: Basis, likely: boolean): Row {
	const back = route.kind === "back";
	return {
		key: `${route.from}-${route.outcome}`,
		icon: back ? Undo2Icon : NavigationIcon,
		waits: back,
		label: back ? "back to" : "then",
		lead: route.outcome,
		title: `When ${route.from} says ${route.outcome}, ${back ? "back to" : "then"} ${route.to}`,
		place: back
			? `${route.to} again`
			: `${route.to}${route.ends ? " · ready" : ""}`,
		trail: routeTime(route, basis),
		likely,
	};
}

function gateRow(gate: NonNullable<Route["gate"]>, basis: Basis): Row {
	return {
		key: `gate-${gate.nodeId}`,
		icon: HandIcon,
		waits: true,
		label: "asks",
		lead: `${gate.nodeId} asks`,
		title: `${gate.nodeId} asks you`,
		place: "a Gate for you",
		trail:
			basis === "last" && gate.lastAsked !== null
				? `last: ${gate.lastAsked ? "yes" : "no"}`
				: "you",
		likely: false,
	};
}

export function RouteRows({ forecast }: { forecast: RunForecast }) {
	if (forecast.routes.length === 0) return null;
	const usual = usualRoute(forecast);
	const gates = new Map<string, NonNullable<Route["gate"]>>();
	for (const route of forecast.routes) {
		if (route.gate) gates.set(route.gate.nodeId, route.gate);
	}
	const rows = [
		...forecast.routes.map((route) =>
			routeRow(route, forecast.basis, route === usual),
		),
		...[...gates.values()].map((gate) => gateRow(gate, forecast.basis)),
	];
	return (
		<section aria-label="Routes ahead" className="flex flex-col gap-1">
			{rows.map((row) => (
				<p
					key={row.key}
					title={row.title}
					className={cn(
						"flex h-8 min-w-0 items-center gap-2 rounded-md px-2 text-xs",
						row.likely
							? "bg-muted font-medium text-foreground"
							: "text-muted-foreground",
					)}
				>
					<row.icon
						className={cn(
							"size-3.5 shrink-0",
							row.waits ? "text-status-waiting" : "text-status-running",
						)}
						aria-hidden="true"
					/>
					<span className="min-w-0 truncate">{row.lead}</span>
					<ArrowRightIcon
						className="size-3 shrink-0 text-muted-foreground"
						aria-label={row.label}
					/>
					<span className="min-w-0 truncate font-mono font-normal text-muted-foreground">
						{row.place}
					</span>
					<span className="ml-auto shrink-0 font-mono tabular-nums">
						{row.trail}
					</span>
				</p>
			))}
		</section>
	);
}

function usualRoute(forecast: RunForecast): Route | null {
	if (forecast.basis !== "range" && forecast.basis !== "usual") return null;
	let best: Route | null = null;
	for (const route of forecast.routes) {
		if (route.kind !== "ahead" || !route.leftMs) continue;
		if (!best?.leftMs || route.leftMs.count > best.leftMs.count) best = route;
	}
	return best;
}

function ordinal(n: number): string {
	if (n === 2) return "2nd";
	if (n === 3) return "3rd";
	return `${n}th`;
}

function routeTime(route: Route, basis: Basis): string | null {
	if (basis === "none") {
		if (route.steps === null) return null;
		const count = `${route.steps} ${route.steps === 1 ? "step" : "steps"}`;
		return route.kind === "back" ? `+${count}` : count;
	}
	if (basis === "last") {
		if (route.lastTimes === null) return null;
		if (route.kind === "back") {
			return route.lastTimes > 0 ? `last: ${route.lastTimes}×` : "last: no";
		}
		if (route.lastTry === null) return "last: no";
		return route.lastTry === 1
			? "last: yes"
			: `last: ${ordinal(route.lastTry)} try`;
	}
	if (route.kind === "back") {
		return route.extraMs ? `+${rangeWords(route.extraMs, basis)}` : null;
	}
	return route.leftMs ? rangeWords(route.leftMs, basis) : null;
}
