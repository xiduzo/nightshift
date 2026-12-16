import {
	type CostSteadiness,
	formatWeekdayDate,
	type SpendDays,
	timesUsual,
} from "@nightshift/client";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@nightshift/ui/components/card";
import {
	type ChartConfig,
	ChartContainer,
	ChartTooltip,
	ChartTooltipContent,
} from "@nightshift/ui/components/chart";
import type { ReactNode } from "react";
import { Bar, ComposedChart, Line, XAxis, YAxis } from "recharts";
import { formatCost, formatSpan } from "@/shared/format";
import { STEADINESS_TONE } from "@/shared/spread-strip";
import { whWords } from "./spend-energy";

const NIGHTS_CHART = {
	kept: { label: "Spent", color: "var(--chart-1)" },
	saves: { label: "Part a change could save", color: "var(--status-waiting)" },
	wh: { label: "≈ Energy", color: "var(--status-waiting)" },
} satisfies ChartConfig;

export function SpendTiles({ days }: { days: SpendDays }) {
	const rated = days.flows.filter((flow) => flow.score !== null);
	const count = (steadiness: CostSteadiness) =>
		rated.filter((flow) => flow.score?.steadiness === steadiness).length;
	const worst = rated
		.filter((flow) => flow.score?.steadiness === "unsteady")
		.map((flow) => ({ flow, times: longest(flow) }))
		.sort((a, b) => b.times - a.times)[0]?.flow;
	const changes = days.savings.length;
	const measured =
		days.energy.wh !== null && days.energy.measuredWh >= days.energy.wh;
	return (
		<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-[1.9fr_1fr_1fr]">
			<Card size="sm">
				<CardHeader>
					<CardDescription>Spent in the last {days.range} days</CardDescription>
					<Figure
						value={formatCost(days.total)}
						sub={
							<>
								{days.energy.wh !== null ? (
									<span className="text-status-waiting">
										{whWords(days.energy.wh, measured)}
									</span>
								) : null}
								{days.ms > 0 ? (
									<span>{formatSpan(days.ms)} of run time</span>
								) : null}
							</>
						}
					/>
				</CardHeader>
				<CardContent className="flex flex-col gap-2">
					<NightsChart days={days} />
					<div className="flex flex-wrap gap-x-3.5 gap-y-1 text-xs text-muted-foreground">
						<span className="flex items-center gap-1.5">
							<span
								className="size-2 rounded-xs bg-chart-1"
								aria-hidden="true"
							/>
							Spent
						</span>
						<span className="flex items-center gap-1.5">
							<span
								className="size-2 rounded-xs bg-status-waiting"
								aria-hidden="true"
							/>
							Part a change could save
						</span>
						<span className="flex items-center gap-1.5">
							<span
								className="h-0.5 w-3 rounded-full bg-status-waiting"
								aria-hidden="true"
							/>
							≈ Energy
						</span>
					</div>
				</CardContent>
			</Card>
			<Card size="sm">
				<CardHeader>
					<CardDescription>How steady your flows are</CardDescription>
					<Figure
						value={
							rated.length > 0
								? `${count("steady")} of ${rated.length} steady`
								: "—"
						}
						sub={
							rated.length > 0 ? (
								<>
									<span className={STEADINESS_TONE.unsteady.text}>
										{count("unsteady")} hard to predict
									</span>
									<span className={STEADINESS_TONE.varies.text}>
										{count("varies")}{" "}
										{count("varies") === 1 ? "varies" : "vary"}
									</span>
								</>
							) : null
						}
					/>
				</CardHeader>
				<CardContent className="flex flex-1 flex-col gap-3 text-sm text-muted-foreground">
					{rated.length > 0 ? (
						<span
							className="flex h-1.5 w-full gap-px overflow-hidden rounded-full"
							aria-hidden="true"
						>
							{STEADINESS_ORDER.map((steadiness) => (
								<span
									key={steadiness}
									className={STEADINESS_TONE[steadiness].fill}
									style={{ flexGrow: count(steadiness) }}
								/>
							))}
						</span>
					) : null}
					<p className="mt-auto">
						{rated.length === 0
							? "No flow has enough finished runs yet."
							: worst
								? hardest(worst)
								: "Time, tokens and energy of most runs stay within 20% of a usual run."}
					</p>
				</CardContent>
			</Card>
			<Card size="sm">
				<CardHeader>
					<CardDescription>You could save</CardDescription>
					<Figure
						value={changes > 0 ? formatCost(days.saves) : "—"}
						sub={
							changes > 0 ? (
								<>
									{days.savesWh !== null && days.savesWh > 0 ? (
										<span className="text-status-waiting">
											{whWords(days.savesWh, false)}
										</span>
									) : null}
									{days.savesMs > 0 ? (
										<span>{formatSpan(days.savesMs)} less run time</span>
									) : null}
								</>
							) : null
						}
					/>
				</CardHeader>
				<CardContent className="mt-auto text-sm text-muted-foreground">
					{changes > 0
						? couldSave(days, changes)
						: "Night Shift found no way to save in these days."}
				</CardContent>
			</Card>
		</div>
	);
}

const STEADINESS_ORDER: CostSteadiness[] = ["steady", "varies", "unsteady"];

function Figure({ value, sub }: { value: ReactNode; sub: ReactNode }) {
	return (
		<div className="flex flex-col gap-0.5 tabular-nums">
			<CardTitle className="text-2xl font-semibold tracking-tight group-data-[size=sm]/card:text-2xl">
				{value}
			</CardTitle>
			{sub ? (
				<span className="flex flex-wrap gap-x-3 text-sm font-medium text-muted-foreground">
					{sub}
				</span>
			) : null}
		</div>
	);
}

type Flow = SpendDays["flows"][number];

function longest(flow: Flow): number {
	const { time } = flow;
	return time && time.median > 0 ? time.max / time.median : 0;
}

function hardest(flow: Flow): string {
	const parts = [
		flow.time
			? `the longest run took ${timesUsual(flow.time.max, flow.time.median)} a usual run`
			: null,
		flow.tokens
			? `used ${timesUsual(flow.tokens.max, flow.tokens.median)} the tokens`
			: null,
	].filter((part) => part !== null);
	return parts.length > 0
		? `${flow.flow}: ${parts.join(", and ")}.`
		: `${flow.flow} is the hardest to predict.`;
}

function percent(part: number, whole: number | null): number | null {
	return whole !== null && whole > 0 ? Math.round((part / whole) * 100) : null;
}

function couldSave(days: SpendDays, changes: number): string {
	const shares = [
		[percent(days.saves, days.total), "the money"],
		[percent(days.savesWh ?? 0, days.energy.wh), "the energy"],
		[percent(days.savesMs, days.ms), "the run time"],
	]
		.filter(([share]) => share !== null && share !== 0)
		.map(([share, of]) => `${share}% of ${of}`);
	const joined =
		shares.length > 1
			? `${shares.slice(0, -1).join(", ")} and ${shares.at(-1)}`
			: (shares[0] ?? "");
	return `${joined.charAt(0).toUpperCase()}${joined.slice(1)}, with ${changes} ${changes === 1 ? "change" : "changes"}.`;
}

function NightsChart({ days }: { days: SpendDays }) {
	const data = days.perNight.map((day) => ({
		night: day.night,
		kept: Math.max(day.costUsd - day.saves, 0),
		saves: Math.min(day.saves, day.costUsd),
		wh: day.wh,
	}));
	return (
		<ChartContainer config={NIGHTS_CHART} className="aspect-auto h-16 w-full">
			<ComposedChart
				data={data}
				margin={{ top: 4, right: 0, bottom: 0, left: 0 }}
			>
				<XAxis dataKey="night" hide />
				<YAxis yAxisId="usd" hide />
				<YAxis yAxisId="wh" hide orientation="right" />
				<ChartTooltip
					cursor={false}
					content={
						<ChartTooltipContent
							labelFormatter={(_, payload) => {
								const night = payload[0]?.payload?.night;
								return typeof night === "number"
									? formatWeekdayDate(night)
									: "";
							}}
							formatter={(value, name) => (
								<span className="flex w-full justify-between gap-3 tabular-nums">
									<span className="text-muted-foreground">
										{NIGHTS_CHART[name as keyof typeof NIGHTS_CHART]?.label}
									</span>
									<span>
										{name === "wh"
											? whWords(Number(value), false)
											: formatCost(Number(value))}
									</span>
								</span>
							)}
						/>
					}
				/>
				<Bar
					dataKey="kept"
					stackId="day"
					yAxisId="usd"
					fill="var(--color-kept)"
				/>
				<Bar
					dataKey="saves"
					stackId="day"
					yAxisId="usd"
					fill="var(--color-saves)"
					radius={[2, 2, 0, 0]}
				/>
				<Line
					dataKey="wh"
					yAxisId="wh"
					type="monotone"
					stroke="var(--color-wh)"
					strokeWidth={1.5}
					dot={false}
					connectNulls
				/>
			</ComposedChart>
		</ChartContainer>
	);
}
