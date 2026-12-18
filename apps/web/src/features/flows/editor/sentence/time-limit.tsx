import { Button } from "@nightshift/ui/components/button";
import {
	type ChartConfig,
	ChartContainer,
} from "@nightshift/ui/components/chart";
import {
	ToggleGroup,
	ToggleGroupItem,
} from "@nightshift/ui/components/toggle-group";
import { Bar, BarChart, Cell, XAxis } from "recharts";
import { formatSpan } from "@/shared/format";
import type { StationFacts } from "./sentence-model";

const EDGES_MS = [
	10_000,
	30_000,
	60_000,
	2 * 60_000,
	5 * 60_000,
	15 * 60_000,
	30 * 60_000,
	60 * 60_000,
	2 * 3_600_000,
	4 * 3_600_000,
	8 * 3_600_000,
	24 * 3_600_000,
] as const;

const PRESETS = [5, 15, 60, 240] as const;

const CHART = {
	visits: { label: "Visits", color: "var(--outcome-violet)" },
} satisfies ChartConfig;

export function TimeLimitEditor({
	value,
	facts,
	onChange,
}: {
	value: number | undefined;
	facts: StationFacts | undefined;
	onChange: (minutes: number | undefined) => void;
}) {
	const ms = facts?.ms ?? [];
	const limit = value === undefined ? null : value * 60_000;
	const over = limit === null ? 0 : ms.filter((each) => each > limit).length;
	const bins = binsOf(ms);
	return (
		<div className="flex flex-col gap-3">
			{ms.length > 0 ? (
				<>
					<ChartContainer config={CHART} className="aspect-auto h-24 w-full">
						<BarChart
							data={bins}
							margin={{ top: 4, right: 0, bottom: 0, left: 0 }}
						>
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
					<p className="text-xs text-muted-foreground">
						{limit === null
							? `The longest of ${ms.length} took ${formatSpan(Math.max(...ms))}.`
							: over === 0
								? `${formatSpan(limit)} covers all ${ms.length}.`
								: `${over} of ${ms.length} took longer than ${formatSpan(limit)}.`}
					</p>
				</>
			) : (
				<p className="text-xs text-muted-foreground">
					No runs reached this step yet.
				</p>
			)}
			<ToggleGroup
				variant="outline"
				size="sm"
				value={[value === undefined ? "none" : String(value)]}
				onValueChange={(next) => {
					const [picked] = next;
					if (picked === undefined) return;
					onChange(picked === "none" ? undefined : Number(picked));
				}}
			>
				<ToggleGroupItem value="none">None</ToggleGroupItem>
				{PRESETS.map((minutes) => (
					<ToggleGroupItem key={minutes} value={String(minutes)}>
						{formatSpan(minutes * 60_000)}
					</ToggleGroupItem>
				))}
				{value !== undefined && !PRESETS.includes(value as never) ? (
					<ToggleGroupItem value={String(value)}>
						{formatSpan(value * 60_000)}
					</ToggleGroupItem>
				) : null}
			</ToggleGroup>
			{value !== undefined ? (
				<Button
					variant="ghost"
					size="sm"
					className="self-start"
					onClick={() => onChange(undefined)}
				>
					Remove the limit
				</Button>
			) : null}
		</div>
	);
}

type Bin = { label: string; from: number; visits: number };

function binsOf(ms: readonly number[]): Bin[] {
	if (ms.length === 0) return [];
	const longest = Math.max(...ms);
	const edges = EDGES_MS.filter(
		(_edge, index) => index === 0 || (EDGES_MS[index - 1] ?? 0) <= longest,
	);
	return edges.map((edge, index) => {
		const from = index === 0 ? 0 : (edges[index - 1] ?? 0);
		const last = index === edges.length - 1;
		return {
			label: formatSpan(edge),
			from,
			visits: ms.filter((value) => value >= from && (last || value < edge))
				.length,
		};
	});
}
