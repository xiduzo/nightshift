import {
	type CostSteadiness,
	formatWh,
	type SpendFlow,
	scoreTitle,
	steadinessHint,
	steadinessLabel,
	timesUsual,
} from "@nightshift/client";
import { Badge } from "@nightshift/ui/components/badge";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nightshift/ui/components/tooltip";
import { cn } from "@nightshift/ui/lib/utils";
import { formatDuration, formatTokens } from "@/shared/format";
import { SpreadStrip, STEADINESS_TONE } from "@/shared/spread-strip";

const STEADINESS_ORDER: CostSteadiness[] = ["steady", "varies", "unsteady"];

export function energyMeasured(
	flow: Pick<SpendFlow, "energyWh" | "measuredWh">,
) {
	return flow.energyWh !== null && flow.measuredWh >= flow.energyWh;
}

export function FlowScore({ flow }: { flow: SpendFlow }) {
	const { score, nothing } = flow;
	if (!score) {
		return (
			<span className="text-xs text-muted-foreground">
				{flow.time
					? nothing.runs > 0
						? "Too few runs that did work"
						: "Too few runs to compare"
					: nothing.runs > 0
						? "Found nothing to do"
						: "No finished run with a cost"}
			</span>
		);
	}
	const tone = STEADINESS_TONE[score.steadiness];
	const measured = energyMeasured(flow);
	const plots = [
		{
			label: "Time",
			spread: flow.time,
			steadiness: flow.steady.time,
			show: formatDuration,
			estimate: false,
		},
		{
			label: "Tokens",
			spread: flow.tokens,
			steadiness: flow.steady.tokens,
			show: formatTokens,
			estimate: false,
		},
		{
			label: "Energy",
			spread: flow.energy,
			steadiness: flow.steady.energy,
			show: (wh: number) => `${measured ? "" : "≈ "}${formatWh(wh)}`,
			estimate: !measured,
		},
	];
	const longest = flow.time
		? timesUsual(flow.time.max, flow.time.median)
		: null;
	const count = Math.max(flow.time?.count ?? 0, flow.tokens?.count ?? 0);
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Badge
						variant="outline"
						className={cn(
							"h-6 w-36 cursor-default justify-start gap-1.5 border-transparent",
							tone.tint,
							tone.text,
						)}
					/>
				}
			>
				<span
					className={cn("size-1.5 rounded-full", tone.fill)}
					aria-hidden="true"
				/>
				{steadinessLabel(score.steadiness)}
			</TooltipTrigger>
			<TooltipContent className="flex w-96 max-w-sm flex-col items-start gap-2 p-3 tabular-nums">
				<span className="text-sm font-medium">{scoreTitle(score)}</span>
				<span className="grid w-full grid-cols-[3.5rem_1fr_4rem] items-center gap-x-3 gap-y-1">
					{plots.map(({ label, spread, steadiness, show, estimate }) => (
						<span key={label} className="contents">
							<span className="opacity-70">{label}</span>
							{spread ? (
								<SpreadStrip
									spread={spread}
									steadiness={estimate ? "varies" : steadiness}
								/>
							) : (
								<span className="opacity-70">—</span>
							)}
							<span
								className={cn("text-right", estimate && "text-status-waiting")}
							>
								{spread ? show(spread.median) : ""}
							</span>
						</span>
					))}
				</span>
				<span>
					{[
						flow.time && flow.time.count > 1
							? `${nothing.runs > 0 ? "Runs that did work" : "Most runs"} take ${formatDuration(flow.time.q1)} to ${formatDuration(flow.time.q3)}`
							: null,
						flow.tokens && flow.tokens.count > 1
							? `use ${formatTokens(flow.tokens.q1)} to ${formatTokens(flow.tokens.q3)} tokens`
							: null,
					]
						.filter((part) => part !== null)
						.join(" and ")}
					.{longest ? ` The longest run took ${longest} a usual run.` : ""}
				</span>
				{nothing.runs > 0 ? (
					<span>
						{nothing.runs === 1 ? "1 run" : `${nothing.runs} runs`} found
						nothing to do
						{nothing.time
							? `, in about ${formatDuration(nothing.time.median)}`
							: ""}
						. The score leaves them out.
					</span>
				) : null}
				{measured ? null : (
					<span className="text-status-waiting">
						≈ Energy is an estimate from the tokens, so it moves with them.
					</span>
				)}
				<span className="opacity-70">
					The worst of the three decides.{" "}
					{count === 1
						? "From 1 run that did work."
						: `From ${count} runs that did work.`}
				</span>
			</TooltipContent>
		</Tooltip>
	);
}

export function FlowScoreLegend() {
	return (
		<div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted-foreground">
			{STEADINESS_ORDER.map((steadiness) => (
				<Tooltip key={steadiness}>
					<TooltipTrigger
						render={<span className="flex items-center gap-1.5" />}
					>
						<span
							className={cn(
								"size-2 rounded-xs",
								STEADINESS_TONE[steadiness].fill,
							)}
							aria-hidden="true"
						/>
						{steadinessLabel(steadiness)}
					</TooltipTrigger>
					<TooltipContent>{steadinessHint(steadiness)}</TooltipContent>
				</Tooltip>
			))}
			<span className="text-status-waiting">
				≈ energy follows tokens when it is an estimate, so it never decides the
				score alone
			</span>
			<span className="text-status-finished">
				cleaner hours = more sun and wind in the grid forecast than the rest of
				that day · a forecast for the whole country, not for your own power
			</span>
		</div>
	);
}
