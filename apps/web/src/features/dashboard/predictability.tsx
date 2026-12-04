import { formatWh, lastRunEnergy, measuredWords } from "@nightshift/client";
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
import type { FlowHealthRow, Spread } from "@/shared/api";
import { EstimateNote } from "@/shared/energy";
import { formatCost, formatDuration, formatTokens } from "@/shared/format";
import { EnergyLine } from "./energy-cells";
import { CostLine, costNotes, TimeLine } from "./flow-cells";

type Measure = {
	label: string;
	spread: Spread | null;
	show: (value: number) => string;
};

function measuresOf(row: FlowHealthRow): Measure[] {
	return [
		{ label: "Time", spread: row.watch.length, show: formatDuration },
		{ label: "Cost", spread: row.cost, show: formatCost },
		{
			label: "Tokens",
			spread: row.tokenUse,
			show: (count) => formatTokens(count),
		},
		{
			label: "≈ Energy",
			spread: row.energy,
			show: (wh) => `≈ ${formatWh(wh)}`,
		},
	];
}

export function Predictability({ row }: { row: FlowHealthRow }) {
	const measures = measuresOf(row);
	const known = measures.filter((measure) => measure.spread !== null);
	const notes = costNotes(row);
	const energy = row.energyLast ? lastRunEnergy(row.energyLast) : null;
	const counts = Math.max(
		...known.map((measure) => measure.spread?.count ?? 0),
	);
	return (
		<Tooltip>
			<TooltipTrigger render={<span className="flex flex-col gap-1" />}>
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
							{measures.map(({ label, spread, show }) => (
								<TableRow key={label}>
									<TableCell className="py-1">{label}</TableCell>
									{spread === null ? (
										<TableCell colSpan={3} className="py-1 text-right">
											—
										</TableCell>
									) : (
										<>
											<TableCell className="py-1 text-right">
												{show(spread.median)}
											</TableCell>
											<TableCell className="py-1 text-right">
												{spread.count > 1
													? `${show(spread.q1)} – ${show(spread.q3)}`
													: "—"}
											</TableCell>
											<TableCell className="py-1 text-right">
												{show(spread.max)}
											</TableCell>
										</>
									)}
								</TableRow>
							))}
						</TableBody>
					</Table>
				)}
				{energy ? <span>{energy}</span> : null}
				{row.energyLast ? (
					<span>
						{measuredWords(row.energyLast.wh, row.energyLast.measuredWh)}
					</span>
				) : null}
				{notes.map((note) => (
					<span key={note}>{note}</span>
				))}
				{row.energy ? <EstimateNote /> : null}
				{counts > 0 ? (
					<span className="text-muted-foreground">
						{counts === 1
							? "From 1 finished run."
							: `From ${counts} finished runs.`}
					</span>
				) : null}
			</TooltipContent>
		</Tooltip>
	);
}
