import type { ApiOutputs } from "@nightshift/client";
import { Progress } from "@nightshift/ui/components/progress";
import { cn } from "@nightshift/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import {
	ArrowRightIcon,
	HandIcon,
	TimerIcon,
	Undo2Icon,
	ZapIcon,
} from "lucide-react";
import { useEffect } from "react";
import { orpc, type RunDetail } from "@/shared/api";
import { formatWh } from "@/shared/energy";
import {
	formatDateTime,
	formatDuration,
	formatTime,
	useNow,
} from "@/shared/format";
import { LocalTime } from "@/shared/time";
import { comparedWords } from "../status";
import { ItemRow } from "./topic";

type Forecast = NonNullable<ApiOutputs["dashboard"]["runForecast"]>;
type Route = Forecast["routes"][number];
type Range = NonNullable<Forecast["leftMs"]>;

const MINUTE = 60_000;

function minutes(ms: number): string {
	if (ms < MINUTE) return "<1m";
	const total = Math.round(ms / MINUTE);
	if (total < 60) return `${total}m`;
	return `${Math.floor(total / 60)}h ${String(total % 60).padStart(2, "0")}m`;
}

function rangeWords(range: Range, basis: Forecast["basis"]): string {
	return basis === "usual"
		? `≈ ${minutes(range.median)}`
		: `${minutes(range.min)}–${minutes(range.max)}`;
}

export function useRunForecast(run: RunDetail, stepCount: number) {
	const forecast = useQuery({
		...orpc.dashboard.runForecast.queryOptions({ input: { runId: run.id } }),
		enabled: run.endedAt === null,
		refetchInterval: 60_000,
		meta: { quietErrors: true },
	});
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
	forecast: Forecast;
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
	const share =
		ready && !late && leftMs
			? Math.min(100, (inStep / Math.max(1, leftMs.median)) * 100)
			: null;
	const usual = forecast.usualMs;

	return (
		<section
			aria-label="Where the run is"
			className="mb-2 flex flex-col gap-2 rounded-lg border bg-muted/30 p-3"
		>
			<p className="flex items-baseline gap-2">
				<span
					className="size-2 shrink-0 self-center rounded-full bg-status-sleeping"
					aria-hidden="true"
				/>
				<span className="min-w-0 truncate font-mono text-base font-medium text-status-sleeping">
					{forecast.nodeId ?? "Starting"}
				</span>
				<span className="ml-auto shrink-0 text-sm font-medium tabular-nums">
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
			<Progress
				value={share}
				aria-label={share === null ? "Progress not known" : "Progress"}
			/>
			<p className="flex items-center gap-2 text-xs">
				<TimerIcon
					className="size-3.5 text-muted-foreground"
					aria-hidden="true"
				/>
				<span className="tabular-nums">
					{formatDuration(inStep)}
					<span className="text-muted-foreground">
						{" "}
						in this step · {forecast.stepsDone}
						{forecast.stepsUsual === null
							? ` ${forecast.stepsDone === 1 ? "step" : "steps"} done`
							: ` of about ${forecast.stepsUsual} steps`}
					</span>
				</span>
				<span className="ml-auto text-muted-foreground tabular-nums">
					{basis === "none"
						? "no usual time yet"
						: basis === "last"
							? forecast.lastMs === null
								? null
								: `last time ${minutes(forecast.lastMs)}`
							: usual
								? `usual ${rangeWords(usual, basis)}`
								: null}
				</span>
			</p>
			<EnergyLine runId={run.id} />
			<HistoryNote forecast={forecast} late={late} />
		</section>
	);
}

function HistoryNote({
	forecast,
	late,
}: {
	forecast: Forecast;
	late: boolean;
}) {
	const { basis, runs, changedAt } = forecast;
	const text = late
		? "This run takes longer than the earlier runs of this flow."
		: basis === "none"
			? "First run of this flow. Times show after 3 runs."
			: basis === "last"
				? `Only ${runs === 1 ? "1 earlier run" : `${runs} earlier runs`}. These are the times of the last one, not a guess.`
				: basis === "range"
					? `From ${runs} earlier runs. The range narrows with more runs.`
					: null;
	if (!text && changedAt === null) return null;
	return (
		<p
			className={cn(
				"text-xs",
				late || changedAt !== null
					? "text-status-waiting"
					: "text-muted-foreground",
			)}
		>
			{changedAt !== null ? (
				<>
					You changed this flow on{" "}
					<LocalTime at={changedAt}>{formatDateTime(changedAt)}</LocalTime>.
					These times include runs from before that.{" "}
				</>
			) : null}
			{text}
		</p>
	);
}

export function RouteRows({ forecast }: { forecast: Forecast }) {
	if (forecast.routes.length === 0) return null;
	return (
		<section aria-label="Routes ahead" className="mb-2 flex flex-col gap-1">
			{forecast.routes.map((route) => (
				<ItemRow
					key={`${route.from}-${route.outcome}`}
					icon={route.kind === "back" ? Undo2Icon : ArrowRightIcon}
					title={
						<>
							<span className="font-mono">{route.from}</span>{" "}
							<span className="text-muted-foreground">says</span>{" "}
							{route.outcome}
						</>
					}
					place={
						<span className="flex items-center gap-1">
							{route.kind === "back" ? "back to " : "then "}
							<span className="font-mono">{route.to}</span>
							{route.asksYou ? (
								<>
									{" "}
									· a Gate for you
									<HandIcon className="size-3" aria-hidden="true" />
								</>
							) : null}
						</span>
					}
					trail={
						<span className="tabular-nums">
							{routeTime(route, forecast.basis)}
						</span>
					}
				/>
			))}
		</section>
	);
}

function routeTime(route: Route, basis: Forecast["basis"]): string | null {
	if (basis === "none") return null;
	if (basis === "last") {
		if (route.lastTimes === null) return null;
		if (route.kind === "back") return `last: ${route.lastTimes}×`;
		return route.lastTimes > 0 ? "last: yes" : "last: no";
	}
	if (route.kind === "back") {
		return route.extraMs === null ? null : `+≈ ${minutes(route.extraMs)}`;
	}
	return route.leftMs ? rangeWords(route.leftMs, basis) : null;
}

function EnergyLine({ runId }: { runId: string }) {
	const energy = useQuery({
		...orpc.dashboard.runEnergy.queryOptions({ input: { runId } }),
		staleTime: 15_000,
		meta: { quietErrors: true },
	}).data;
	if (!energy) return null;
	const compared = comparedWords(energy);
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
