import type { SpendDays } from "@nightshift/client";
import {
	Table,
	TableBody,
	TableCell,
	TableFooter,
	TableHead,
	TableHeader,
	TableRow,
} from "@nightshift/ui/components/table";
import { cn } from "@nightshift/ui/lib/utils";
import type { ReactNode } from "react";
import { formatCost } from "@/shared/format";
import { FlowScore, FlowScoreLegend } from "./flow-score";
import { EnergyCell, whWords } from "./spend-energy";

const NAMES_SHOWN = 4;

export function SpendFlows({
	days,
	projectName,
}: {
	days: SpendDays;
	projectName: (projectId: string) => string | undefined;
}) {
	const paid = days.flows.filter((flow) => flow.spent > 0);
	const free = days.flows.filter((flow) => flow.spent <= 0);
	const freeWh = free.reduce<number | null>(
		(sum, flow) => (flow.energyWh === null ? sum : (sum ?? 0) + flow.energyWh),
		null,
	);
	const freeMeasured = free.reduce((sum, flow) => sum + flow.measuredWh, 0);
	return (
		<div className="flex flex-col gap-3">
			<Table>
				<TableHeader>
					<TableRow>
						<TableHead>Flow</TableHead>
						<TableHead className="w-40">Predictability</TableHead>
						<TableHead className="text-right">Spent</TableHead>
						<TableHead className="text-right">Energy</TableHead>
						<TableHead className="text-right">Could save</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{paid.map((flow) => (
						<TableRow key={flow.key}>
							<TableCell className="py-3">
								<FlowName
									name={flow.flow}
									sub={[
										projectName(flow.projectId) ?? "Removed project",
										flow.usual
											? `usual ${formatCost(flow.usual.median)}`
											: `${flow.runs} ${flow.runs === 1 ? "run" : "runs"}`,
									].join(" · ")}
								/>
							</TableCell>
							<TableCell>
								<FlowScore flow={flow} />
							</TableCell>
							<TableCell className="text-right font-medium tabular-nums">
								{formatCost(flow.spent)}
							</TableCell>
							<TableCell className="text-right">
								<EnergyCell
									wh={flow.energyWh}
									measuredWh={flow.measuredWh}
									cleaner={flow.cleaner}
								/>
							</TableCell>
							<TableCell className="text-right">
								<Saves usd={flow.saves} wh={flow.savesWh} />
							</TableCell>
						</TableRow>
					))}
					{days.quick.spent > 0 ? (
						<PlainRow
							title="Quick runs"
							sub={`${days.quick.runs} ${days.quick.runs === 1 ? "run" : "runs"} without a flow`}
							spent={formatCost(days.quick.spent)}
						/>
					) : null}
					{free.length > 0 ? (
						<PlainRow
							title={`${free.length} ${free.length === 1 ? "flow" : "flows"} that cost nothing`}
							sub={
								free
									.slice(0, NAMES_SHOWN)
									.map((flow) => flow.flow)
									.join(", ") + (free.length > NAMES_SHOWN ? ", …" : "")
							}
							spent={formatCost(0)}
							energy={
								<EnergyCell
									wh={freeWh}
									measuredWh={freeMeasured}
									cleaner={null}
								/>
							}
						/>
					) : null}
				</TableBody>
				<TableFooter className="bg-transparent">
					<TableRow className="hover:bg-transparent">
						<TableCell className="py-3">
							<span className="flex flex-col gap-0.5">
								<span className="font-semibold">
									Total in the last {days.range} days
								</span>
								<span className="text-xs font-normal text-muted-foreground tabular-nums">
									{days.runs} {days.runs === 1 ? "run" : "runs"}
								</span>
							</span>
						</TableCell>
						<TableCell />
						<TableCell className="text-right font-semibold tabular-nums">
							{formatCost(days.total)}
						</TableCell>
						<TableCell className="text-right">
							<EnergyCell
								wh={days.energy.wh}
								measuredWh={days.energy.measuredWh}
								cleaner={days.energy.cleaner}
								strong
							/>
						</TableCell>
						<TableCell className="text-right">
							<Saves usd={days.saves} wh={days.savesWh} strong />
						</TableCell>
					</TableRow>
				</TableFooter>
			</Table>
			<FlowScoreLegend />
		</div>
	);
}

function FlowName({ name, sub }: { name: string; sub: string }) {
	return (
		<span className="flex min-w-0 flex-col gap-0.5">
			<span className="truncate font-mono font-medium">{name}</span>
			<span className="truncate text-xs text-muted-foreground">{sub}</span>
		</span>
	);
}

function Saves({
	usd,
	wh,
	strong = false,
}: {
	usd: number;
	wh: number | null;
	strong?: boolean;
}) {
	if (usd <= 0) {
		return <span className="text-status-finished">—</span>;
	}
	return (
		<span className="flex flex-col items-end gap-0.5 tabular-nums">
			<span
				className={cn(
					"text-status-finished",
					strong ? "font-semibold" : "font-medium",
				)}
			>
				{formatCost(usd)}
			</span>
			{wh !== null && wh > 0 ? (
				<span className="text-xs whitespace-nowrap text-status-waiting">
					{whWords(wh, false)}
				</span>
			) : null}
		</span>
	);
}

function PlainRow({
	title,
	sub,
	spent,
	energy,
}: {
	title: string;
	sub: string;
	spent: ReactNode;
	energy?: ReactNode;
}) {
	return (
		<TableRow>
			<TableCell colSpan={2} className="max-w-0 py-3">
				<span className="flex min-w-0 flex-col gap-0.5">
					<span>{title}</span>
					<span className="truncate text-xs text-muted-foreground">{sub}</span>
				</span>
			</TableCell>
			<TableCell className="text-right font-medium tabular-nums">
				{spent}
			</TableCell>
			<TableCell className="text-right">{energy ?? null}</TableCell>
			<TableCell className="text-right text-status-finished">—</TableCell>
		</TableRow>
	);
}
