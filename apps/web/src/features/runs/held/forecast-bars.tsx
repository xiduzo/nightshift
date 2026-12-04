import type { HoldPreview } from "@nightshift/client";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nightshift/ui/components/tooltip";
import { cn } from "@nightshift/ui/lib/utils";
import { formatTime } from "@/shared/format";

type Hour = HoldPreview["hours"][number];

export function ForecastBars({
	hours,
	picked,
}: {
	hours: readonly Hour[];
	picked: number | null;
}) {
	if (hours.length === 0) return null;
	const top = Math.max(...hours.map((hour) => hour.share), 1);
	return (
		<div className="flex flex-col gap-1">
			<div className="flex h-10 items-end gap-px" aria-hidden="true">
				{hours.map((hour) => (
					<Tooltip key={hour.at}>
						<TooltipTrigger
							render={
								<span className="flex h-full flex-1 flex-col justify-end" />
							}
						>
							<span
								className={cn(
									"min-h-px rounded-t-[2px]",
									hour.cleaner
										? "bg-status-finished"
										: "bg-muted-foreground/30",
									hour.at === picked && "ring-2 ring-foreground",
								)}
								style={{ height: `${(hour.share / top) * 100}%` }}
							/>
						</TooltipTrigger>
						<TooltipContent className="tabular-nums">
							{formatTime(hour.at)}: {Math.round(hour.share)}% sun and wind
							{hour.cleaner ? ", a cleaner hour" : ""}
						</TooltipContent>
					</Tooltip>
				))}
			</div>
			<div className="flex justify-between text-xs text-muted-foreground tabular-nums">
				<span>{formatTime(hours[0]?.at ?? 0)}</span>
				<span>{formatTime(hours.at(-1)?.at ?? 0)}</span>
			</div>
		</div>
	);
}
