import { energyCompared, formatWh, type RunForecast } from "@nightshift/client";
import { Alert, AlertDescription } from "@nightshift/ui/components/alert";
import {
	Item,
	ItemActions,
	ItemContent,
	ItemMedia,
	ItemTitle,
} from "@nightshift/ui/components/item";
import { cn } from "@nightshift/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import {
	ChartNoAxesColumnIcon,
	ClockAlertIcon,
	HandIcon,
	HistoryIcon,
	InfoIcon,
	type LucideIcon,
	SendIcon,
	TimerIcon,
	TriangleAlertIcon,
	Undo2Icon,
	ZapIcon,
} from "lucide-react";
import { type ReactNode, useEffect } from "react";
import type { RunDetail } from "@/shared/api";
import {
	formatDateTime,
	formatDuration,
	formatTime,
	useNow,
} from "@/shared/format";
import { LocalTime } from "@/shared/time";
import { runEnergyQueries } from "../queries";

type Route = RunForecast["routes"][number];
type Range = NonNullable<RunForecast["leftMs"]>;
type Basis = RunForecast["basis"];
type Ready = { min: number; median: number; max: number };
type Leg = { key: string; grow: number; tone: keyof typeof LEG_TONE };

const MINUTE = 60_000;
const MAX_STEP_LEGS = 24;

const LEG_TONE = {
	done: "bg-status-finished",
	now: "bg-status-running",
	ahead: "bg-muted-foreground/30",
	window: "bg-muted",
} as const;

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
}: {
	run: RunDetail;
	forecast: RunForecast;
}) {
	const now = useNow(1000);
	const { basis, leftMs, nodeStartedAt } = forecast;
	const inStep = nodeStartedAt === null ? 0 : now - nodeStartedAt;
	const ready: Ready | null =
		(basis === "range" || basis === "usual") &&
		leftMs !== null &&
		nodeStartedAt !== null
			? {
					min: nodeStartedAt + leftMs.min,
					median: nodeStartedAt + leftMs.median,
					max: nodeStartedAt + leftMs.max,
				}
			: null;
	const late = ready !== null && now > ready.max;
	const onTime = ready !== null && !late ? ready : null;

	return (
		<section
			aria-label="Where the run is"
			className="mb-2 flex flex-col gap-2.5 rounded-lg border bg-muted/30 p-3"
		>
			<p className="flex items-baseline gap-2">
				<span
					className="size-2 shrink-0 self-center rounded-full bg-status-running"
					aria-hidden="true"
				/>
				<span className="min-w-0 truncate font-mono text-base font-medium text-status-running">
					{forecast.nodeId ?? "Starting"}
				</span>
				<span className="ml-auto shrink-0 font-mono text-sm font-medium tabular-nums">
					{onTime ? (
						<LocalTime at={onTime.median}>
							{basis === "usual"
								? `≈ ${formatTime(onTime.median)}`
								: `${formatTime(onTime.min)}–${formatTime(onTime.max)}`}
						</LocalTime>
					) : (
						formatDuration(now - run.createdAt)
					)}
				</span>
				<span className="shrink-0 text-xs text-muted-foreground">
					{onTime ? "ready" : "so far"}
				</span>
			</p>
			<div className="flex flex-col gap-1.5">
				<RouteBar
					forecast={forecast}
					legs={
						onTime
							? timeLegs(run.createdAt, now, forecast, onTime)
							: stepLegs(forecast)
					}
					flag={onTime !== null && basis === "usual"}
				/>
				<BarLabels
					forecast={forecast}
					createdAt={run.createdAt}
					ready={onTime}
				/>
			</div>
			<p className="flex items-center gap-2 text-xs">
				<TimerIcon
					className="size-3.5 text-muted-foreground"
					aria-hidden="true"
				/>
				<span className="font-mono tabular-nums">{formatDuration(inStep)}</span>
				<span className="sr-only">in this step</span>
				<span className="ml-auto text-muted-foreground tabular-nums">
					{stepUsual(forecast)}
				</span>
			</p>
			<EnergyLine runId={run.id} />
			<HistoryNotes forecast={forecast} late={late} />
		</section>
	);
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

function stepLegs(forecast: RunForecast): Leg[] {
	const { stepAt } = forecast;
	const total = Math.max(stepAt, forecast.stepsTotal ?? stepAt);
	if (total > MAX_STEP_LEGS) {
		const legs: Leg[] = [
			{ key: "done", grow: stepAt - 1, tone: "done" },
			{ key: "now", grow: 1, tone: "now" },
			{ key: "ahead", grow: total - stepAt, tone: "ahead" },
		];
		return legs.filter((leg) => leg.grow > 0);
	}
	return Array.from({ length: total }, (_, index) => ({
		key: `step-${index}`,
		grow: 1,
		tone: index < stepAt - 1 ? "done" : index === stepAt - 1 ? "now" : "ahead",
	}));
}

function timeLegs(
	createdAt: number,
	now: number,
	forecast: RunForecast,
	ready: Ready,
): Leg[] {
	const startedAt = forecast.nodeStartedAt ?? createdAt;
	const end = forecast.basis === "usual" ? ready.median : ready.min;
	const remain = Math.max(0, end - now);
	const ahead = forecast.aheadMs.filter((ms) => ms > 0);
	const sum = ahead.reduce((total, ms) => total + ms, 0);
	const parts = sum > 0 ? ahead.map((ms) => ms / sum) : [1];
	const legs: Leg[] = [
		{ key: "done", grow: startedAt - createdAt, tone: "done" },
		{ key: "now", grow: now - startedAt, tone: "now" },
		...parts.map(
			(part, index): Leg => ({
				key: `ahead-${index}`,
				grow: remain * part,
				tone: "ahead",
			}),
		),
	];
	if (forecast.basis === "range") {
		legs.push({
			key: "window",
			grow: ready.max - Math.max(ready.min, now),
			tone: "window",
		});
	}
	return legs.filter((leg) => leg.grow > 0);
}

function RouteBar({
	forecast,
	legs,
	flag,
}: {
	forecast: RunForecast;
	legs: Leg[];
	flag: boolean;
}) {
	return (
		<div
			role="img"
			aria-label={`Step ${stepsWords(forecast)}`}
			className="flex h-2 items-center gap-0.5"
		>
			{legs.map((leg) => (
				<span
					key={leg.key}
					className={cn(
						"h-1 min-w-0.5 basis-0 rounded-full",
						LEG_TONE[leg.tone],
					)}
					style={{ flexGrow: leg.grow }}
				/>
			))}
			{flag ? (
				<span
					className="size-2 shrink-0 rounded-full border-[1.5px] border-foreground bg-background"
					aria-hidden="true"
				/>
			) : null}
		</div>
	);
}

function BarLabels({
	forecast,
	createdAt,
	ready,
}: {
	forecast: RunForecast;
	createdAt: number;
	ready: Ready | null;
}) {
	if (ready && forecast.basis === "usual") return null;
	const left = ready ? (
		<LocalTime at={createdAt}>{formatTime(createdAt)}</LocalTime>
	) : (
		stepsWords(forecast)
	);
	const right = ready ? (
		<LocalTime at={ready.min}>
			{formatTime(ready.min)} … {formatTime(ready.max)}
		</LocalTime>
	) : forecast.basis === "last" && forecast.lastMs !== null ? (
		`last run: ${minutes(forecast.lastMs)}`
	) : null;
	return (
		<p className="flex items-center gap-2 font-mono text-[0.625rem] text-muted-foreground tabular-nums">
			<span>{left}</span>
			<span className="ml-auto">{right}</span>
		</p>
	);
}

function basisNote(
	forecast: RunForecast,
): { icon: LucideIcon; text: string } | null {
	const { basis, runs } = forecast;
	if (basis === "none") {
		return {
			icon: InfoIcon,
			text: "First run of this flow. Times show after 3 runs.",
		};
	}
	if (basis === "last") {
		return {
			icon: HistoryIcon,
			text:
				runs === 1
					? "Only 1 earlier run. These are its times, not a guess."
					: `Only ${runs} earlier runs. These are the times of the last one, not a guess.`,
		};
	}
	if (basis === "range") {
		return {
			icon: ChartNoAxesColumnIcon,
			text: `From ${runs} earlier runs. The range narrows with more runs.`,
		};
	}
	return null;
}

function HistoryNotes({
	forecast,
	late,
}: {
	forecast: RunForecast;
	late: boolean;
}) {
	const { runs, changed } = forecast;
	const note = late
		? {
				icon: ClockAlertIcon,
				text: "This run takes longer than the earlier runs of this flow.",
			}
		: changed === null
			? basisNote(forecast)
			: null;
	return (
		<>
			{changed !== null ? (
				<Alert
					role="note"
					className="border-status-waiting/40 bg-status-waiting/10 px-2.5 py-2 text-xs text-status-waiting"
				>
					<TriangleAlertIcon className="size-3.5" aria-hidden="true" />
					<AlertDescription className="text-xs text-status-waiting/90">
						You changed this flow on{" "}
						<LocalTime at={changed.at}>{formatDateTime(changed.at)}</LocalTime>.{" "}
						{changed.runsBefore === runs
							? `These times come from ${runs} ${runs === 1 ? "run" : "runs"} before that.`
							: `${changed.runsBefore} of these ${runs} runs are from before that.`}
					</AlertDescription>
				</Alert>
			) : null}
			{note ? (
				<Alert role="note" className="border-0 bg-muted/60 px-2.5 py-2 text-xs">
					<note.icon
						className="size-3.5 text-muted-foreground"
						aria-hidden="true"
					/>
					<AlertDescription className="text-xs">{note.text}</AlertDescription>
				</Alert>
			) : null}
		</>
	);
}

type Row = {
	key: string;
	icon: LucideIcon;
	tone: string;
	title: ReactNode;
	place: ReactNode;
	trail: string | null;
	likely: boolean;
};

function routeRow(route: Route, basis: Basis, likely: boolean): Row {
	const back = route.kind === "back";
	return {
		key: `${route.from}-${route.outcome}`,
		icon: back ? Undo2Icon : SendIcon,
		tone: back ? "text-status-waiting" : "text-status-running",
		title: (
			<>
				<span className="font-mono">{route.from}</span> {route.outcome}
			</>
		),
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
		tone: "text-status-waiting",
		title: (
			<>
				<span className="font-mono">{gate.nodeId}</span> asks
			</>
		),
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
	const likely = likelyRoute(forecast);
	const gates = new Map<string, NonNullable<Route["gate"]>>();
	for (const route of forecast.routes) {
		if (route.gate) gates.set(route.gate.nodeId, route.gate);
	}
	const rows = [
		...forecast.routes.map((route) =>
			routeRow(route, forecast.basis, route === likely),
		),
		...[...gates.values()].map((gate) => gateRow(gate, forecast.basis)),
	];
	return (
		<section aria-label="Routes ahead" className="mb-2 flex flex-col gap-0.5">
			{rows.map((row) => (
				<Item
					key={row.key}
					size="xs"
					variant={row.likely ? "muted" : "default"}
					className="flex-nowrap py-1.5"
				>
					<ItemMedia variant="icon">
						<row.icon className={row.tone} aria-hidden="true" />
					</ItemMedia>
					<ItemContent className="min-w-0">
						<ItemTitle
							className={cn(
								"w-full min-w-0 text-xs",
								row.likely
									? "font-semibold"
									: "font-normal text-muted-foreground",
							)}
						>
							<span className="shrink-0">{row.title}</span>
							<span
								className="font-normal text-muted-foreground"
								aria-hidden="true"
							>
								→
							</span>
							<span className="min-w-0 truncate font-mono font-normal text-muted-foreground">
								{row.place}
							</span>
						</ItemTitle>
					</ItemContent>
					{row.trail ? (
						<ItemActions
							className={cn(
								"shrink-0 font-mono text-xs tabular-nums",
								row.likely ? "text-foreground" : "text-muted-foreground",
							)}
						>
							{row.trail}
						</ItemActions>
					) : null}
				</Item>
			))}
		</section>
	);
}

function likelyRoute(forecast: RunForecast): Route | null {
	const ahead = forecast.routes.filter((route) => route.kind === "ahead");
	let best: Route | null = ahead[0] ?? null;
	for (const route of ahead) {
		if ((route.leftMs?.count ?? 0) > (best?.leftMs?.count ?? 0)) best = route;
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

function EnergyLine({ runId }: { runId: string }) {
	const energy = useQuery(runEnergyQueries.energy(runId, true)).data;
	if (!energy) return null;
	const compared = energyCompared(energy.position);
	return (
		<p className="flex items-center gap-2 text-xs">
			<ZapIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
			<span className="tabular-nums">≈ {formatWh(energy.wh)}</span>
			<span className="ml-auto text-muted-foreground">
				{compared ? `${compared} for this flow` : "no usual energy yet"}
			</span>
		</p>
	);
}
