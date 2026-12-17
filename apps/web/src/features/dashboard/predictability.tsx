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
import type { FlowHealthRow, Spread } from "@/shared/api";
import { formatCost, formatDuration, formatTokens } from "@/shared/format";
import { EnergyLine, energyFigure } from "./energy-cells";
import { CostLine, costNotes, TimeLine } from "./flow-cells";

const OUTLIER_TIMES = 3;

type Measure = {
	label: string;
	spread: Spread | null;
	show: (value: number) => string;
	estimate?: boolean;
};

function measuresOf(row: FlowHealthRow): Measure[] {
	return [
		{ label: "Time", spread: row.watch.length, show: formatDuration },
		{ label: "Cost", spread: row.cost, show: formatCost },
		{
			label: "Energy",
			spread: row.energy,
			show: (wh) => energyFigure(row, wh),
			estimate: !row.energyMeasured,
		},
	];
}

function spanOf({ show }: Measure, spread: Spread): string {
	if (spread.count < 2) return "—";
	const low = show(spread.q1);
	const high = show(spread.q3).replace(/^≈ /, "");
	return `${low} – ${high}`;
}

function longestWords(length: Spread | null): string | null {
	if (!length || length.median <= 0) return null;
	const times = Math.round(length.max / length.median);
	if (times < OUTLIER_TIMES) return null;
	return `The longest run took ${times}× a usual run.`;
}

function estimateWords(row: FlowHealthRow): string | null {
	if (!row.energy || row.energyMeasured) return null;
	const tokens = row.tokenUse
		? ` from ${formatTokens(row.tokenUse.median)} tokens a run`
		: "";
	return `≈ Energy is an estimate${tokens}. Not exact.`;
}

function fromWords(row: FlowHealthRow, finished: number): string {
	const runs =
		finished === 0
			? null
			: finished === 1
				? "From 1 run that did work."
				: `From ${finished} runs that did work.`;
	const { unfinished } = row;
	if (unfinished.count === 0) return runs ?? "";
	const spent = [
		formatCost(unfinished.costUsd),
		unfinished.wh === null ? null : energyFigure(row, unfinished.wh),
	]
		.filter(Boolean)
		.join(", ");
	const did =
		unfinished.count === 1
			? "1 run that did not finish"
			: `${unfinished.count} runs that did not finish`;
	return [runs, `${did}: ${spent}.`].filter(Boolean).join(" ");
}

export function Predictability({ row }: { row: FlowHealthRow }) {
	const measures = measuresOf(row);
	const known = measures.filter((measure) => measure.spread !== null);
	const finished = Math.max(
		0,
		...known.map((measure) => measure.spread?.count ?? 0),
	);
	const longest = longestWords(row.watch.length);
	const estimate = estimateWords(row);
	return (
		<Tooltip>
			<TooltipTrigger render={<span className="flex flex-col gap-[7px]" />}>
				<TimeLine row={row} />
				<CostLine row={row} />
				<EnergyLine row={row} />
			</TooltipTrigger>
			<TooltipContent className="flex max-w-sm flex-col items-start gap-1.5 tabular-nums">
				{known.length === 0 ? (
					<span>No finished run yet.</span>
				) : (
					<Table className="text-xs">
						<TableHeader>
							<TableRow>
								<TableHead className="h-7" />
								<TableHead className="h-7 text-right">Usual</TableHead>
								<TableHead className="h-7 text-right">Most runs</TableHead>
								<TableHead className="h-7 text-right">Most</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{measures.map((measure) => {
								const { label, spread, show, estimate: rough } = measure;
								const tone = cn(
									"py-1 text-right",
									rough && "text-status-waiting",
								);
								return (
									<TableRow key={label}>
										<TableCell className="py-1 font-medium">{label}</TableCell>
										{spread === null ? (
											<TableCell colSpan={3} className="py-1 text-right">
												—
											</TableCell>
										) : (
											<>
												<TableCell className={tone}>
													{show(spread.median)}
												</TableCell>
												<TableCell className={tone}>
													{spanOf(measure, spread)}
												</TableCell>
												<TableCell className={tone}>
													{show(spread.max)}
												</TableCell>
											</>
										)}
									</TableRow>
								);
							})}
						</TableBody>
					</Table>
				)}
				{longest ? <span>{longest}</span> : null}
				{row.cleaner ? (
					<span className="text-status-finished">
						{row.cleaner.in} of {row.cleaner.of} runs started in a cleaner hour.
					</span>
				) : null}
				{estimate ? (
					<span className="text-status-waiting">{estimate}</span>
				) : null}
				{costNotes(row).map((note) => (
					<span key={note}>{note}</span>
				))}
				{finished > 0 || row.unfinished.count > 0 ? (
					<span className="text-muted-foreground">
						{fromWords(row, finished)}
					</span>
				) : null}
			</TooltipContent>
		</Tooltip>
	);
}
