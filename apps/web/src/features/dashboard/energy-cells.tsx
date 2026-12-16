import {
	cleanerPercent,
	cleanerShareWords,
	formatWh,
} from "@nightshift/client";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nightshift/ui/components/tooltip";
import { cn } from "@nightshift/ui/lib/utils";
import { LeafIcon } from "lucide-react";
import type { DayRangeSummary, FlowHealthRow } from "@/shared/api";
import { GridSource } from "@/shared/energy";
import { SpreadStrip } from "@/shared/spread-strip";
import { LINE, NoLine } from "./line";

export function CleanerTicks({ runs }: { runs: FlowHealthRow["lastRuns"] }) {
	return (
		<div className="flex items-center gap-0.5" aria-hidden="true">
			{[...runs].reverse().map((run) => (
				<span
					key={run.runId}
					className={cn(
						"h-0.5 w-[7px]",
						run.cleaner === true && "bg-status-finished",
						run.cleaner === false && "bg-muted-foreground/40",
						run.cleaner === null && "bg-muted-foreground/20",
					)}
				/>
			))}
		</div>
	);
}

export function CleanerShare({
	cleaner,
}: {
	cleaner: FlowHealthRow["cleaner"];
}) {
	if (!cleaner) return null;
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<span className="inline-flex items-center gap-1 text-status-finished" />
				}
			>
				<LeafIcon className="size-3" aria-hidden="true" />
				{cleanerShareWords(cleaner)}
			</TooltipTrigger>
			<TooltipContent className="flex max-w-xs flex-col items-start gap-0.5">
				<span>
					{cleaner.in} of {cleaner.of} runs started in a cleaner hour.
				</span>
				<span className="text-muted-foreground">
					A cleaner hour has more sun and wind in the grid forecast than the
					other hours of that day.
				</span>
				<GridSource />
			</TooltipContent>
		</Tooltip>
	);
}

export function energyFigure(row: FlowHealthRow, wh: number): string {
	return row.energyMeasured ? formatWh(wh) : `≈ ${formatWh(wh)}`;
}

export function EnergyLine({ row }: { row: FlowHealthRow }) {
	const { energy } = row;
	if (!energy) return <NoLine />;
	return (
		<span className={LINE}>
			<SpreadStrip
				spread={energy}
				steadiness={row.energyMeasured ? row.steady.energy : "varies"}
			/>
			<span
				className={cn(
					"text-right text-xs whitespace-nowrap tabular-nums",
					row.energyMeasured ? "text-muted-foreground" : "text-status-waiting",
				)}
			>
				{energyFigure(row, energy.median)}
			</span>
		</span>
	);
}

export function CleanerHeadline({ days }: { days: DayRangeSummary }) {
	const { now, before } = days.cleaner;
	if (!now) return null;
	const percent = cleanerPercent(now);
	const earlier = before ? cleanerPercent(before) : null;
	return (
		<Tooltip>
			<TooltipTrigger
				render={<p className="flex flex-wrap items-baseline gap-x-2 text-sm" />}
			>
				<span className="text-xl font-semibold tabular-nums">{percent}%</span>
				<span className="inline-flex items-center gap-1 text-muted-foreground">
					<LeafIcon className="size-3.5" aria-hidden="true" />
					of runs started in cleaner hours
				</span>
				{earlier === null ? null : earlier === percent ? (
					<span className="text-xs text-muted-foreground">as before</span>
				) : (
					<span className="text-xs text-muted-foreground tabular-nums">
						{earlier < percent ? "up" : "down"} from {earlier}%
					</span>
				)}
			</TooltipTrigger>
			<TooltipContent className="flex max-w-xs flex-col items-start gap-0.5 tabular-nums">
				<span>
					{now.in} of {now.of} runs in the last {days.range} days started in a
					cleaner hour.
				</span>
				{before ? (
					<span>
						{before.in} of {before.of} in the {days.range} days before.
					</span>
				) : null}
				<GridSource />
			</TooltipContent>
		</Tooltip>
	);
}
