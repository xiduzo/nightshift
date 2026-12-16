import {
	type ChangeMeasure,
	type ChangeMeasureKey,
	type ChangeTrend,
	energyChange,
	type FlowChanges,
	formatWh,
	measuresBy,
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
	ToggleGroup,
	ToggleGroupItem,
} from "@nightshift/ui/components/toggle-group";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nightshift/ui/components/tooltip";
import { cn } from "@nightshift/ui/lib/utils";
import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import { formatCost, formatDuration, formatRelative } from "@/shared/format";

type Comparison = FlowChanges["days"];

export type Lens = {
	key: string;
	label: string;
	since: number;
	text: string | null;
	flowChanged: boolean;
	comparison: Comparison;
	before: string;
	after: string;
};

export function lensesOf(changes: FlowChanges, now: number): Lens[] {
	const { lastChange, days, range, window } = changes;
	return [
		...(lastChange
			? [
					{
						key: "change",
						label: `Your change, ${formatRelative(lastChange.change.at, now)}`,
						since: lastChange.change.firstAt,
						text: null,
						flowChanged: false,
						comparison: lastChange,
						before: `${lastChange.before.runs} runs before`,
						after: `${lastChange.after.runs} since`,
					},
				]
			: []),
		{
			key: "days",
			label: `Last ${range} days`,
			since: window.split,
			text: null,
			flowChanged: false,
			comparison: days,
			before: `${range} days before`,
			after: `Last ${range} days`,
		},
		...changes.notes
			.slice()
			.reverse()
			.map((note) => ({
				key: note.id,
				label: `Kept note, ${formatRelative(note.since, now)}`,
				since: note.since,
				text: note.text,
				flowChanged: note.flowChanged,
				comparison: note,
				before: `${note.before.runs} runs before`,
				after: `${note.after.runs} since`,
			})),
	];
}

type Row = {
	key: ChangeMeasureKey;
	label: string;
	value: (measure: ChangeMeasure) => number | null;
	show: (value: number) => string;
	against?: (comparison: Comparison) => string | null;
};

const ROWS: Row[] = [
	{
		key: "finished",
		label: "Finished",
		value: (m) => (m.runs > 0 ? m.finished / m.runs : null),
		show: (v) => `${Math.round(v * 100)}%`,
	},
	{
		key: "unplanned",
		label: "Needed you without a plan",
		value: (m) => m.unplanned,
		show: (v) => `${v.toFixed(1)} a run`,
	},
	{
		key: "waitMs",
		label: "Waited for you",
		value: (m) => (m.waitMs > 0 ? m.waitMs : null),
		show: (v) => `${formatDuration(v)} a run`,
	},
	{
		key: "workMs",
		label: "Work time",
		value: (m) => m.workMs,
		show: (v) => formatDuration(v),
	},
	{
		key: "costUsd",
		label: "Cost",
		value: (m) => m.costUsd,
		show: (v) => formatCost(v),
	},
	{
		key: "cleaner",
		label: "Started in cleaner hours",
		value: (m) => m.cleaner,
		show: (v) => `${Math.round(v * 100)}%`,
	},
	{
		key: "energyWh",
		label: "≈ Energy",
		value: (m) => (m.energyWh ? m.energyWh : null),
		show: (v) => `≈ ${formatWh(v)}`,
		against: (comparison) =>
			comparison.energy ? energyChange(comparison.energy) : null,
	},
];

const LABEL = Object.fromEntries(
	ROWS.map((row) => [row.key, row.label.replace("≈ ", "").toLowerCase()]),
) as Record<ChangeMeasureKey, string>;

function results(measure: ChangeMeasure): string | null {
	const parts = [
		measure.merged + measure.closed > 0
			? `${measure.merged} of ${measure.merged + measure.closed} merged`
			: "",
		measure.rated > 0 ? `${measure.useful} of ${measure.rated} useful` : "",
	].filter(Boolean);
	return parts.length > 0 ? parts.join(" · ") : null;
}

function known(row: Row, comparison: Comparison): boolean {
	return (
		row.value(comparison.before) !== null ||
		row.value(comparison.after) !== null
	);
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

function names(keys: ChangeMeasureKey[]): string {
	const words = keys.map((key) => LABEL[key]);
	if (words.length < 2) return words.join("");
	return `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

function Headline({ lens }: { lens: Lens }) {
	const { comparison } = lens;
	const by = measuresBy(comparison);
	const shown = (keys: ChangeMeasureKey[]) =>
		keys.filter((key) =>
			known(ROWS.find((row) => row.key === key) as Row, comparison),
		);
	const better = shown(by.better);
	const worse = shown(by.worse);
	const sentence =
		comparison.verdict === "few"
			? "Wait for more runs before you judge it."
			: lens.text !== null
				? better.length + worse.length > 0
					? `Moved: ${names([...better, ...worse])}.`
					: "Nothing moved."
				: [
						better.length > 0 ? `Better ${names(better)}.` : "",
						worse.length > 0 ? `Worse ${names(worse)}.` : "",
					]
						.filter(Boolean)
						.join(" ") || "Nothing moved.";
	return (
		<p className="flex flex-wrap items-center gap-2 text-sm">
			{lens.text === null || comparison.verdict === "few" ? (
				<Verdict comparison={comparison} />
			) : null}
			{lens.flowChanged ? (
				<Badge variant="outline">Flow changed too</Badge>
			) : null}
			<span>{sentence}</span>
		</p>
	);
}

function TrendArrow({
	trend,
	after,
	before,
}: {
	trend: ChangeTrend;
	after: number;
	before: number;
}) {
	if (trend === "same" || after === before) return null;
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

function show(row: Row, value: number | null): string {
	return value === null ? "—" : row.show(value);
}

export function BeforeAfter({
	lenses,
	lens,
	onLens,
}: {
	lenses: Lens[];
	lens: Lens;
	onLens: (key: string) => void;
}) {
	const { comparison } = lens;
	const moved = ROWS.filter(
		(row) => comparison.trends[row.key] !== "same" && known(row, comparison),
	);
	const still = ROWS.filter(
		(row) => comparison.trends[row.key] === "same" && known(row, comparison),
	);
	const firstNote = lenses.find((one) => one.text !== null);
	const shownNote = lens.text !== null ? lens : firstNote;
	const options = lenses.filter(
		(one) => one.text === null || one === shownNote,
	);
	const before = results(comparison.before);
	const after = results(comparison.after);
	return (
		<div className="flex flex-col gap-3">
			{options.length > 1 ? (
				<ToggleGroup
					variant="outline"
					size="sm"
					spacing={0}
					aria-label="Compare"
					className="flex-wrap"
					value={[lens.key]}
					onValueChange={(next) => {
						if (next[0]) onLens(next[0]);
					}}
				>
					{options.map((option) => (
						<ToggleGroupItem
							key={option.key}
							value={option.key}
							className="aria-pressed:bg-secondary"
						>
							{option.label}
						</ToggleGroupItem>
					))}
				</ToggleGroup>
			) : null}
			{lens.text ? (
				<p className="text-xs text-muted-foreground">
					<Tooltip>
						<TooltipTrigger
							render={
								<span className="line-clamp-1 cursor-default">
									“{lens.text}”
								</span>
							}
						/>
						<TooltipContent className="max-w-80">{lens.text}</TooltipContent>
					</Tooltip>
				</p>
			) : null}
			<Headline lens={lens} />
			{moved.length > 0 || after !== before ? (
				<Table>
					<TableHeader>
						<TableRow>
							<TableHead />
							<TableHead className="text-right">{lens.before}</TableHead>
							<TableHead className="text-right">{lens.after}</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody className="tabular-nums">
						{moved.map((row) => {
							const was = row.value(comparison.before);
							const is = row.value(comparison.after);
							const against = row.against?.(comparison) ?? null;
							return (
								<TableRow key={row.key}>
									<TableCell className="text-muted-foreground">
										{row.label}
									</TableCell>
									<TableCell className="text-right text-muted-foreground">
										{show(row, was)}
									</TableCell>
									<TableCell className="text-right">
										<span className="inline-flex items-center justify-end gap-1 font-medium">
											{is === null ? "—" : (against ?? row.show(is))}
											{was !== null && is !== null ? (
												<TrendArrow
													trend={comparison.trends[row.key]}
													after={is}
													before={was}
												/>
											) : null}
										</span>
										{against !== null && is !== null ? (
											<span className="block text-xs text-muted-foreground">
												{row.show(is)}
											</span>
										) : null}
									</TableCell>
								</TableRow>
							);
						})}
						{after !== before ? (
							<TableRow>
								<TableCell className="text-muted-foreground">Results</TableCell>
								<TableCell className="text-right text-muted-foreground">
									{before ?? "—"}
								</TableCell>
								<TableCell className="text-right font-medium">
									{after ?? "—"}
								</TableCell>
							</TableRow>
						) : null}
					</TableBody>
				</Table>
			) : null}
			{still.length > 0 ? (
				<p className="text-xs text-muted-foreground">
					No change in {names(still.map((row) => row.key))}.
				</p>
			) : null}
		</div>
	);
}
