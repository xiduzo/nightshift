import {
	type ChangeMeasure,
	type ChangeTrend,
	type FlowChanges,
	verdictLabel,
} from "@nightshift/client";
import { Badge } from "@nightshift/ui/components/badge";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@nightshift/ui/components/table";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nightshift/ui/components/tooltip";
import { cn } from "@nightshift/ui/lib/utils";
import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import type { ReactNode } from "react";
import { formatWh } from "@/shared/energy";
import { formatCost, formatDuration, formatRelative } from "@/shared/format";

type Comparison = FlowChanges["days"];
type Trends = Comparison["trends"];

type Row = {
	label: string;
	value: (measure: ChangeMeasure) => number | null;
	show: (value: number) => string;
	trend?: keyof Trends;
	against?: (after: number, before: number) => string;
};

function energyAgainst(after: number, before: number): string {
	if (before <= 0) return `≈ ${formatWh(after)}`;
	const change = Math.round((after / before - 1) * 100);
	if (Math.abs(change) < 10) return "About the same";
	return `${Math.abs(change)}% ${change > 0 ? "more" : "less"}`;
}

const ROWS: Row[] = [
	{ label: "Runs", value: (m) => m.runs, show: String },
	{
		label: "Finished",
		value: (m) => (m.runs > 0 ? m.finished / m.runs : null),
		show: (v) => `${Math.round(v * 100)}%`,
		trend: "finished",
	},
	{
		label: "Needed you without a plan",
		value: (m) => m.unplanned,
		show: (v) => `${v.toFixed(1)} a run`,
		trend: "unplanned",
	},
	{
		label: "Waited for you",
		value: (m) => m.waitMs,
		show: (v) => (v > 0 ? `${formatDuration(v)} a run` : "—"),
		trend: "waitMs",
	},
	{
		label: "Work time",
		value: (m) => m.workMs,
		show: (v) => formatDuration(v),
		trend: "workMs",
	},
	{
		label: "Cost",
		value: (m) => m.costUsd,
		show: (v) => formatCost(v),
		trend: "costUsd",
	},
	{
		label: "Started in cleaner hours",
		value: (m) => m.cleaner,
		show: (v) => `${Math.round(v * 100)}%`,
		trend: "cleaner",
	},
	{
		label: "≈ Energy",
		value: (m) => m.energyWh,
		show: (v) => `≈ ${formatWh(v)}`,
		trend: "energyWh",
		against: energyAgainst,
	},
];

function results(measure: ChangeMeasure): string {
	const parts = [
		measure.merged + measure.closed > 0
			? `${measure.merged} of ${measure.merged + measure.closed} merged`
			: "",
		measure.rated > 0 ? `${measure.useful} of ${measure.rated} useful` : "",
	].filter(Boolean);
	return parts.length > 0 ? parts.join(" · ") : "—";
}

function Verdict({ comparison }: { comparison: Comparison }) {
	const { verdict } = comparison;
	return (
		<Badge
			variant={
				verdict === "worse"
					? "destructive"
					: verdict === "better"
						? "secondary"
						: "outline"
			}
		>
			{verdictLabel(verdict)}
		</Badge>
	);
}

function TrendArrow({
	trend,
	after,
	before,
}: {
	trend: ChangeTrend;
	after: number | null;
	before: number | null;
}) {
	if (trend === "same" || after === null || before === null) return null;
	const Icon = after > before ? ArrowUpIcon : ArrowDownIcon;
	return (
		<Icon
			className={cn(
				"size-3.5",
				trend === "better" ? "text-status-finished" : "text-status-failed",
			)}
			aria-label={trend === "better" ? "Better" : "Worse"}
		/>
	);
}

type Pair = {
	key: string;
	heading: ReactNode;
	before: string;
	after: string;
	comparison: Comparison | null;
};

function ComparisonTable({ pairs }: { pairs: Pair[] }) {
	return (
		<Table>
			<TableHeader>
				<TableRow>
					<TableHead />
					{pairs.map((pair) => (
						<TableHead key={pair.key} colSpan={2} className="border-l">
							<span className="flex items-center gap-2">{pair.heading}</span>
						</TableHead>
					))}
				</TableRow>
				<TableRow>
					<TableHead />
					{pairs.map((pair) => [
						<TableHead
							key={`${pair.key}-before`}
							className="border-l text-right"
						>
							{pair.before}
						</TableHead>,
						<TableHead key={`${pair.key}-after`} className="text-right">
							{pair.after}
						</TableHead>,
					])}
				</TableRow>
			</TableHeader>
			<TableBody className="tabular-nums">
				{ROWS.map((row) => (
					<TableRow key={row.label}>
						<TableCell className="text-muted-foreground">{row.label}</TableCell>
						{pairs.map(({ key, comparison }) => {
							const before = comparison ? row.value(comparison.before) : null;
							const after = comparison ? row.value(comparison.after) : null;
							return [
								<TableCell
									key={`${key}-before`}
									className="border-l text-right text-muted-foreground"
								>
									{before === null ? "—" : row.show(before)}
								</TableCell>,
								<TableCell key={`${key}-after`} className="text-right">
									<span className="inline-flex items-center justify-end gap-1 font-medium">
										{after === null
											? "—"
											: row.against && before !== null
												? row.against(after, before)
												: row.show(after)}
										{comparison && row.trend ? (
											<TrendArrow
												trend={comparison.trends[row.trend]}
												after={after}
												before={before}
											/>
										) : null}
									</span>
									{row.against && after !== null && before !== null ? (
										<span className="block text-xs text-muted-foreground">
											{row.show(after)}
										</span>
									) : null}
								</TableCell>,
							];
						})}
					</TableRow>
				))}
				<TableRow>
					<TableCell className="text-muted-foreground">Results</TableCell>
					{pairs.map(({ key, comparison }) => [
						<TableCell
							key={`${key}-before`}
							className="border-l text-right text-muted-foreground"
						>
							{comparison ? results(comparison.before) : "—"}
						</TableCell>,
						<TableCell key={`${key}-after`} className="text-right font-medium">
							{comparison ? results(comparison.after) : "—"}
						</TableCell>,
					])}
				</TableRow>
			</TableBody>
		</Table>
	);
}

export function BeforeAfter({
	changes,
	now,
}: {
	changes: FlowChanges;
	now: number;
}) {
	const { lastChange, days, range } = changes;
	return (
		<ComparisonTable
			pairs={[
				{
					key: "change",
					heading: (
						<>
							{lastChange
								? `Your last change, ${formatRelative(lastChange.change.at, now)}`
								: "No change in these days"}
							{lastChange ? <Verdict comparison={lastChange} /> : null}
						</>
					),
					before: lastChange ? `${lastChange.before.runs} runs before` : "",
					after: lastChange ? `${lastChange.after.runs} since` : "",
					comparison: lastChange,
				},
				{
					key: "days",
					heading: (
						<>
							The last {range} days
							<Verdict comparison={days} />
						</>
					),
					before: `${range} days before`,
					after: `Last ${range} days`,
					comparison: days,
				},
			]}
		/>
	);
}

const MAX_NOTES = 2;

export function NotesBeforeAfter({
	changes,
	now,
}: {
	changes: FlowChanges;
	now: number;
}) {
	const notes = changes.notes.slice(-MAX_NOTES).reverse();
	if (notes.length === 0) return null;
	return (
		<ComparisonTable
			pairs={notes.map((note) => ({
				key: note.id,
				heading: (
					<>
						<Tooltip>
							<TooltipTrigger
								render={
									<span>Kept note, {formatRelative(note.since, now)}</span>
								}
							/>
							<TooltipContent className="max-w-80">{note.text}</TooltipContent>
						</Tooltip>
						{note.verdict === "few" ? (
							<Badge variant="outline">{verdictLabel("few")}</Badge>
						) : null}
						{note.flowChanged ? (
							<Badge variant="outline">Flow changed too</Badge>
						) : null}
					</>
				),
				before: `${note.before.runs} runs before`,
				after: `${note.after.runs} since`,
				comparison: note,
			}))}
		/>
	);
}
