import type { HoldPreview } from "@nightshift/client";
import {
	Field,
	FieldDescription,
	FieldLabel,
} from "@nightshift/ui/components/field";
import { Input } from "@nightshift/ui/components/input";
import { useQuery } from "@tanstack/react-query";
import { runQueries } from "@/features/runs/flows-port";
import {
	CleanerHourCard,
	ForecastLine,
	ForecastPanel,
	useGridCountry,
	WAIT_DEFAULT,
	WaitAtMost,
	windowTitle,
} from "@/shared/energy";
import { formatDayTime, formatTime, useNow } from "@/shared/format";
import { LocalTime } from "@/shared/time";
import { latestStart, type When, waitUntilLatest } from "./schedule-when";

type ScheduleWait = {
	trigger: "times" | "webhook";
	nextStart: number | null;
	wait: string;
};

export function useScheduleForecast({
	trigger,
	nextStart,
	wait,
}: ScheduleWait) {
	const now = useNow(60_000);
	const on = wait !== "";
	const from = trigger === "webhook" ? now : nextStart;
	const preview = useQuery({
		...runQueries.holdPreview({
			waitMinutes: Number(wait || WAIT_DEFAULT),
			...(from === null ? {} : { from }),
		}),
		enabled: on && from !== null,
	});
	return { now, from, data: on && preview.isSuccess ? preview.data : null };
}

export function ScheduleCleaner({
	id,
	trigger,
	when,
	nextStart,
	wait,
	onWait,
}: ScheduleWait & {
	id: string;
	when: When;
	onWait: (wait: string) => void;
}) {
	const { now, from, data } = useScheduleForecast({ trigger, nextStart, wait });
	const country = useGridCountry();
	const on = wait !== "";
	const webhook = trigger === "webhook";
	const time = !webhook && when.mode === "simple" ? when.time : null;
	const place = country ? ` · ${country}` : "";
	const latest = time === null ? "" : latestStart(time, wait);
	return (
		<CleanerHourCard
			id={id}
			on={on}
			onOn={(next) => onWait(next ? WAIT_DEFAULT : "")}
			description={
				!on
					? webhook
						? "Starts when its webhook arrives."
						: "Starts at its time."
					: webhook
						? "When a webhook arrives in an hour with little sun and wind, the run waits for a better hour."
						: time !== null
							? `Starts in the hour with the most sun and wind forecast, between ${time} and the latest start.`
							: "Starts in the hour with the most sun and wind forecast after its time."
			}
		>
			{time === null ? (
				<WaitAtMost id={id} minutes={wait} onChange={onWait} />
			) : (
				<Field>
					<FieldLabel htmlFor={`${id}-latest`}>Latest start</FieldLabel>
					<Input
						id={`${id}-latest`}
						type="time"
						value={latest}
						className="w-full font-mono tabular-nums"
						onChange={(event) => {
							const next = waitUntilLatest(time, event.target.value);
							if (next !== null) onWait(next);
						}}
					/>
				</Field>
			)}
			{webhook ? (
				<ForecastPanel title={`Next 24 hours${place}`} preview={data}>
					<WebhookLine preview={data} />
				</ForecastPanel>
			) : from !== null ? (
				<ForecastPanel
					title={`${windowTitle(from, now)}${place}`}
					preview={data}
				>
					<TimesLine preview={data} from={from} now={now} />
				</ForecastPanel>
			) : null}
		</CleanerHourCard>
	);
}

function TimesLine({
	preview,
	from,
	now,
}: {
	preview: HoldPreview | null;
	from: number;
	now: number;
}) {
	const pick = preview?.pick ?? null;
	if (preview === null || pick === null) {
		return (
			<FieldDescription className="text-xs">
				Night Shift picks the hour when the forecast is there. Without a
				forecast, the run starts at its time.
			</FieldDescription>
		);
	}
	if (pick.now) {
		return (
			<ForecastLine>
				{formatTime(from)} has the most sun and wind forecast. The run starts at
				its time.
			</ForecastLine>
		);
	}
	return (
		<ForecastLine>
			{windowTitle(from, now)} about {formatTime(pick.at)} ·{" "}
			{Math.round(pick.share)}% sun and wind forecast
		</ForecastLine>
	);
}

function WebhookLine({ preview }: { preview: HoldPreview | null }) {
	const pick = preview?.pick ?? null;
	return (
		<>
			{preview === null || pick === null ? (
				<FieldDescription className="text-xs">
					No forecast now. Without a forecast, the run starts at once.
				</FieldDescription>
			) : pick.now ? (
				<ForecastLine>
					A webhook now would start at once. This hour has the most sun and wind
					forecast.
				</ForecastLine>
			) : (
				<ForecastLine>
					A webhook now would start about {formatTime(pick.at)} ·{" "}
					{Math.round(pick.share)}% sun and wind forecast
				</ForecastLine>
			)}
			<FieldDescription className="text-xs">
				Urgent work can skip the wait: "Start now" on the waiting run.
			</FieldDescription>
		</>
	);
}

export function WhenLine({
	description,
	times,
	time,
	wait,
}: {
	description: string | null;
	times: readonly number[];
	time: string | null;
	wait: string;
}) {
	const next = times[0] ?? null;
	const { data } = useScheduleForecast({
		trigger: "times",
		nextStart: next,
		wait,
	});
	const latest = time === null ? "" : latestStart(time, wait);
	const pick = data?.pick ?? null;
	if (
		description === null ||
		wait === "" ||
		time === null ||
		latest === "" ||
		next === null
	) {
		return (
			<>
				<span className="text-foreground">{description}</span>. Next:{" "}
				{times.map((at, index) => (
					<span key={at}>
						{index > 0 ? ", " : null}
						<LocalTime at={at}>{formatDayTime(at)}</LocalTime>
					</span>
				))}
			</>
		);
	}
	const between = description.includes(`at ${time}`)
		? description.replace(`at ${time}`, `between ${time} and ${latest}`)
		: `${description}, between ${time} and ${latest}`;
	return (
		<>
			<span className="text-foreground">
				{between}, in the hour with the most sun and wind forecast
			</span>
			. Next:{" "}
			<LocalTime at={pick && !pick.now ? pick.at : next}>
				{pick && !pick.now
					? `about ${formatDayTime(pick.at)}`
					: formatDayTime(next)}
			</LocalTime>
		</>
	);
}
