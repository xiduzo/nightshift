import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nightshift/ui/components/tooltip";
import { cn } from "@nightshift/ui/lib/utils";
import { LeafIcon } from "lucide-react";
import type { FlowHealthRow } from "@/shared/api";
import { SpreadStrip } from "@/shared/spread-strip";

const LINE = "grid w-full grid-cols-[minmax(0,1fr)_4.5rem] items-center gap-3";

function formatWh(wh: number): string {
	if (wh >= 1000) return `${(wh / 1000).toFixed(1)} kWh`;
	if (wh >= 10) return `${Math.round(wh)} Wh`;
	return `${wh.toFixed(1)} Wh`;
}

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
	const percent = Math.round((cleaner.in / cleaner.of) * 100);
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
					other hours of that day. The forecast is for a whole country, not for
					your own power.
				</span>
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
				<span className="text-status-waiting">
					≈ Energy is an estimate from the tokens of each model. Not exact.
				</span>
				<span className="text-muted-foreground">
					{energy.count === 1
						? "From 1 finished run."
						: `From ${energy.count} finished runs.`}
				</span>
			</TooltipContent>
		</Tooltip>
	);
}
