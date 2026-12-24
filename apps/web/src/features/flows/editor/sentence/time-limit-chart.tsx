import {
	type ChartConfig,
	ChartContainer,
} from "@nightshift/ui/components/chart";
import { Bar, BarChart, Cell, XAxis } from "recharts";

const CHART = {
	visits: { label: "Visits", color: "var(--outcome-violet)" },
} satisfies ChartConfig;

export function TimeLimitChart({
	bins,
	limit,
}: {
	bins: { label: string; from: number; visits: number }[];
	limit: number | null;
}) {
	return (
		<ChartContainer config={CHART} className="aspect-auto h-24 w-full">
			<BarChart data={bins} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
				<XAxis
					dataKey="label"
					tickLine={false}
					axisLine={false}
					interval={1}
					className="font-mono"
				/>
				<Bar dataKey="visits" radius={1}>
					{bins.map((bin) => (
						<Cell
							key={bin.label}
							fill={
								limit !== null && bin.from >= limit
									? "var(--outcome-orange)"
									: "var(--color-visits)"
							}
						/>
					))}
				</Bar>
			</BarChart>
		</ChartContainer>
	);
}
