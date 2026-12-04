import {
	comparisonNeeds,
	energyCompared,
	usualRunEnergy,
} from "@nightshift/client";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nightshift/ui/components/tooltip";
import { useQuery } from "@tanstack/react-query";
import { orpc } from "@/shared/api";
import { EstimateNote, formatWh } from "@/shared/energy";

export function RunEnergy({
	runId,
	computer,
}: {
	runId: string;
	computer?: { wh: number; kind: "measured" | "cpu" } | undefined;
}) {
	const energy = useQuery({
		...orpc.dashboard.runEnergy.queryOptions({ input: { runId } }),
		staleTime: 60_000,
		meta: { quietErrors: true },
	}).data;
	if (!energy) return null;
	const words = energyCompared(energy.position) ?? `≈ ${formatWh(energy.wh)}`;
	const usual = usualRunEnergy(energy);
	const needs = comparisonNeeds(energy);
	return (
		<>
			<span aria-hidden="true"> · </span>
			<Tooltip>
				<TooltipTrigger
					render={
						<span className="underline decoration-dotted underline-offset-4" />
					}
				>
					{words}
				</TooltipTrigger>
				<TooltipContent className="flex max-w-xs flex-col items-start gap-0.5 tabular-nums">
					<span>This run used ≈ {formatWh(energy.wh)}.</span>
					{computer ? (
						<span>
							Of that, this computer used{" "}
							{computer.kind === "measured"
								? `${formatWh(computer.wh)}, measured`
								: `≈ ${formatWh(computer.wh)}, from its CPU time`}
							. The rest is the estimate of the models.
						</span>
					) : null}
					{usual ? <span>{usual}</span> : null}
					{needs ? <span>{needs}</span> : null}
					<EstimateNote />
				</TooltipContent>
			</Tooltip>
		</>
	);
}
