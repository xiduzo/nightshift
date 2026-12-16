import { useQuery } from "@tanstack/react-query";
import { runQueries } from "@/features/runs/flows-port";
import type { ScheduleSummary } from "@/shared/api";
import { ForecastBars, startSentence } from "@/shared/energy";
import { formatDayTime, formatTime } from "@/shared/format";

const NO_WAIT_MINUTES = 15;

export function NextStartChart({ schedule }: { schedule: ScheduleSummary }) {
	const from = schedule.nextAt;
	const shows =
		schedule.enabled &&
		schedule.webhook === undefined &&
		schedule.flow !== undefined &&
		from !== null;
	const preview = useQuery({
		...runQueries.holdPreview({
			waitMinutes: schedule.cleanerWaitMinutes ?? NO_WAIT_MINUTES,
			...(from === null ? {} : { from }),
		}),
		enabled: shows,
		meta: { quietErrors: true },
	});
	const data = preview.data;
	if (!shows || !data || data.hours.length === 0 || from === null) return null;
	const pick = data.pick;
	const line =
		schedule.cleanerWaitMinutes === undefined
			? startSentence(data)
			: pick && !pick.now
				? `Waits for about ${formatTime(pick.at)}, the hour with the most sun and wind forecast.`
				: "Waits for the hour with the most sun and wind forecast.";
	return (
		<div className="flex flex-col gap-1.5">
			<span className="text-xs text-muted-foreground">
				Next start · {formatDayTime(from)}
			</span>
			<ForecastBars preview={data} compact />
			{line ? <p className="text-xs text-muted-foreground">{line}</p> : null}
		</div>
	);
}
