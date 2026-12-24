import {
	type ChartConfig,
	ChartContainer,
	ChartTooltip,
	ChartTooltipContent,
} from "@nightshift/ui/components/chart";
import { Bar, BarChart, XAxis } from "recharts";

const STARTS_CHART = {
	cleaner: { label: "In a cleaner hour", color: "var(--status-finished)" },
	other: { label: "Other hours", color: "var(--muted-foreground)" },
} satisfies ChartConfig;

export function StartsChart({
	startsByHour,
	cleanerByHour,
}: {
	startsByHour: readonly number[];
	cleanerByHour: readonly number[];
}) {
	const data = startsByHour.map((count, hour) => {
		const cleaner = cleanerByHour[hour] ?? 0;
		return {
			hour: String(hour).padStart(2, "0"),
			cleaner,
			other: count - cleaner,
		};
	});
	return (
		<ChartContainer config={STARTS_CHART} className="aspect-auto h-20 w-full">
			<BarChart data={data} margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
				<XAxis
					dataKey="hour"
					tickLine={false}
					axisLine={false}
					interval={5}
					className="font-mono"
				/>
				<ChartTooltip cursor={false} content={<ChartTooltipContent />} />
				<Bar dataKey="cleaner" stackId="hour" fill="var(--color-cleaner)" />
				<Bar
					dataKey="other"
					stackId="hour"
					fill="var(--color-other)"
					radius={[1, 1, 0, 0]}
				/>
			</BarChart>
		</ChartContainer>
	);
}
