import type { ApiOutputs } from "@nightshift/client";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nightshift/ui/components/tooltip";
import { useQuery } from "@tanstack/react-query";
import { orpc } from "@/shared/api";
import { EstimateNote, formatWh } from "@/shared/energy";

type RunEnergyRead = NonNullable<ApiOutputs["dashboard"]["runEnergy"]>;

export function comparedWords(energy: Pick<RunEnergyRead, "position">) {
	const { position } = energy;
	if (position === null) return null;
	return position.kind === "typical"
		? "typical energy"
		: `${position.percent}% ${position.kind === "above" ? "more" : "less"} energy`;
}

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
	const { position } = energy;
	const words = comparedWords(energy) ?? `≈ ${formatWh(energy.wh)}`;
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
					{energy.usual === null ? null : (
						<span>
							A usual run of this flow uses ≈ {formatWh(energy.usual)}, from{" "}
							{energy.runs} finished runs.
						</span>
					)}
					{position === null && energy.runs < 5 ? (
						<span>A comparison needs 5 finished runs of this flow.</span>
					) : null}
					<EstimateNote />
				</TooltipContent>
			</Tooltip>
		</>
	);
}
