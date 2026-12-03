import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nightshift/ui/components/tooltip";
import { cn } from "@nightshift/ui/lib/utils";
import { LeafIcon } from "lucide-react";
import type { DayRangeSummary, FlowHealthRow } from "@/shared/api";
import {
	cleanerPercent,
	EstimateNote,
	formatWh,
	GridSource,
} from "@/shared/energy";
import { SpreadStrip } from "@/shared/spread-strip";

const LINE = "grid w-full grid-cols-[minmax(0,1fr)_4.5rem] items-center gap-3";

export function CleanerTicks({ runs }: { runs: FlowHealthRow["lastRuns"] }) {
	if (runs.every((run) => run.cleaner === null)) return null;
	return (
		<div className="flex items-center gap-0.75" aria-hidden="true">
			{[...runs].reverse().map((run) => (
				<span
					key={run.runId}
					className={cn(
						"h-0.5 w-2",
						run.cleaner === true && "bg-status-finished",
						run.cleaner === false && "bg-muted-foreground/40",
						run.cleaner === null &&
							"border-t border-dashed border-muted-foreground/40",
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
	const percent = cleanerPercent(cleaner);
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<span className="inline-flex items-center gap-1 text-status-finished" />
				}
			>
				<LeafIcon className="size-3" aria-hidden="true" />
				{percent}% in cleaner hours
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

function positionWords(last: NonNullable<FlowHealthRow["energyLast"]>): string {
	const { position } = last;
	if (!position) return `≈ ${formatWh(last.wh)}`;
	if (position.kind === "typical") return "Typical";
	return `${position.percent}% ${position.kind}`;
}

export function EnergyCell({ row }: { row: FlowHealthRow }) {
	const { energy, energyLast } = row;
	if (!energy || !energyLast) {
		return (
			<span className={LINE}>
				<span />
				<span className="text-right text-muted-foreground">—</span>
			</span>
		);
	}
	const marked =
		energyLast.position?.kind === "above" && energyLast.position.marked;
	return (
		<Tooltip>
			<TooltipTrigger render={<span className={LINE} />}>
				<SpreadStrip spread={energy} steadiness="varies" />
				<span
					className={cn(
						"text-right text-xs whitespace-nowrap tabular-nums",
						marked ? "text-status-waiting" : "text-muted-foreground",
					)}
				>
					{positionWords(energyLast)}
				</span>
			</TooltipTrigger>
			<TooltipContent className="flex max-w-xs flex-col items-start gap-0.5 tabular-nums">
				<span>
					{energyLast.position?.kind === "typical"
						? "The last run used a typical amount of energy."
						: energyLast.position
							? `The last run used ${energyLast.position.percent}% ${energyLast.position.kind === "above" ? "more" : "less"} energy than a typical run.`
							: `The last run used ≈ ${formatWh(energyLast.wh)}.`}
				</span>
				<span>
					A usual run uses ≈ {formatWh(energy.median)}. Most runs use ≈{" "}
					{formatWh(energy.q1)} to {formatWh(energy.q3)}.
				</span>
				<EstimateNote />
				<span className="text-muted-foreground">
					{energy.count === 1
						? "From 1 finished run."
						: `From ${energy.count} finished runs.`}
				</span>
			</TooltipContent>
		</Tooltip>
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
