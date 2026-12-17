import { type HoldPreview, hourOf } from "@nightshift/client";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nightshift/ui/components/tooltip";
import { cn } from "@nightshift/ui/lib/utils";
import { formatTime } from "@/shared/format";

type Hour = HoldPreview["hours"][number];

const HOUR_MS = 3_600_000;

export function inWindow(hour: Hour, window: HoldPreview["window"]): boolean {
	return hour.at + HOUR_MS > window.from && hour.at < window.until;
}

const height = (share: number) => `${Math.min(share, 100)}%`;

export function ForecastBars({
	preview,
	compact = false,
}: {
	preview: HoldPreview;
	compact?: boolean;
}) {
	const picked = preview.pick?.at ?? null;
	const isPicked = (hour: Hour) =>
		picked !== null && hour.at <= picked && picked < hour.at + HOUR_MS;
	const tickEvery = compact ? 6 : 3;
	return (
		<div className="flex flex-col gap-1">
			<div
				className={cn("flex items-end gap-0.5", compact ? "h-12" : "h-28 pt-5")}
				aria-hidden="true"
			>
				{preview.hours.map((hour) => (
					<Tooltip key={hour.at}>
						<TooltipTrigger
							render={<span className="relative h-full flex-1" />}
						>
							{hour.usual ? (
								<span
									className={cn(
										"absolute inset-x-0 bottom-0 rounded-t-[2px] bg-foreground/10",
										!hour.forecast &&
											inWindow(hour, preview.window) &&
											"bg-status-finished/15",
										!hour.forecast && isPicked(hour) && "bg-status-finished/50",
									)}
									style={{ height: height(hour.usual.high) }}
								/>
							) : null}
							{hour.forecast ? (
								<span
									className={cn(
										"absolute inset-x-0 bottom-0 rounded-t-[2px]",
										isPicked(hour)
											? "bg-status-finished"
											: inWindow(hour, preview.window)
												? "bg-status-finished/40"
												: "bg-muted-foreground/40",
									)}
									style={{ height: height(hour.forecast.share) }}
								/>
							) : null}
							{hour.usual ? (
								<span
									className="absolute inset-x-0 h-0.5 bg-foreground"
									style={{ bottom: height(hour.usual.usual) }}
								/>
							) : null}
							{isPicked(hour) && !compact ? <PickedShare hour={hour} /> : null}
						</TooltipTrigger>
						<TooltipContent className="flex flex-col gap-0.5 tabular-nums">
							<span className="font-medium">
								{formatTime(hour.at)}
								{hour.forecast?.cleaner ? " · a cleaner hour" : ""}
							</span>
							{hour.forecast ? (
								<span>
									Sun {Math.round(hour.forecast.sun)}% · Wind{" "}
									{Math.round(hour.forecast.wind)}%
								</span>
							) : (
								<span>No forecast yet</span>
							)}
							{hour.usual ? (
								<span className="text-muted-foreground">
									Usually {Math.round(hour.usual.usual)}%, most often{" "}
									{Math.round(hour.usual.low)}–{Math.round(hour.usual.high)}%
								</span>
							) : null}
						</TooltipContent>
					</Tooltip>
				))}
			</div>
			<div
				className="flex gap-0.5 font-mono text-[10px] text-muted-foreground tabular-nums"
				aria-hidden="true"
			>
				{preview.hours.map((hour) => {
					const local = hourOf(hour.at);
					return (
						<span key={hour.at} className="flex-1 text-center">
							{local % tickEvery === 0 ? String(local).padStart(2, "0") : ""}
						</span>
					);
				})}
			</div>
		</div>
	);
}

const PICKED_LABEL =
	"absolute inset-x-0 -translate-y-full pb-1 text-center text-[10px] font-medium text-status-finished tabular-nums";

function PickedShare({ hour }: { hour: Hour }) {
	if (hour.forecast) {
		return (
			<span
				className={PICKED_LABEL}
				style={{ bottom: height(hour.forecast.share) }}
			>
				{Math.round(hour.forecast.share)}%
			</span>
		);
	}
	if (!hour.usual) return null;
	return (
		<span className={PICKED_LABEL} style={{ bottom: height(hour.usual.high) }}>
			≈{Math.round(hour.usual.usual)}%
		</span>
	);
}
