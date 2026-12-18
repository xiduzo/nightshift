import type { FlowRoutes } from "@nightshift/client";
import type { Flow } from "@nightshift/flows";
import { Progress } from "@nightshift/ui/components/progress";
import { formatCost, formatSpan } from "@/shared/format";
import { type StationNumber, topSpend, topWaits } from "./route-facts";

export function RouteLegend({
	flow,
	routes,
	onSelect,
}: {
	flow: Flow;
	routes: FlowRoutes;
	onSelect: (nodeId: string) => void;
}) {
	const spend = topSpend(flow, routes);
	const waits = topWaits(flow, routes);
	if (spend.length === 0 && waits.length === 0) return null;
	return (
		<div className="flex w-52 flex-col gap-4 rounded-lg bg-background/90 p-3 backdrop-blur-sm">
			{spend.length > 0 ? (
				<Rows
					title="Spend, all runs"
					rows={spend}
					format={formatCost}
					onSelect={onSelect}
				/>
			) : null}
			{waits.length > 0 ? (
				<Rows
					title="Average time"
					rows={waits}
					format={formatSpan}
					onSelect={onSelect}
				/>
			) : null}
		</div>
	);
}

function Rows({
	title,
	rows,
	format,
	onSelect,
}: {
	title: string;
	rows: StationNumber[];
	format: (value: number) => string;
	onSelect: (nodeId: string) => void;
}) {
	return (
		<div className="flex flex-col gap-2">
			<h3 className="font-mono text-xs tracking-wider text-muted-foreground uppercase">
				{title}
			</h3>
			{rows.map((row) => (
				<button
					key={row.nodeId}
					type="button"
					onClick={() => onSelect(row.nodeId)}
					className="flex flex-col gap-1 rounded-sm text-left text-xs outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
				>
					<span className="flex justify-between gap-2">
						<span className="truncate">{row.name}</span>
						<span className="font-mono tabular-nums">{format(row.value)}</span>
					</span>
					<Progress value={row.share * 100} className="h-1" />
				</button>
			))}
		</div>
	);
}
