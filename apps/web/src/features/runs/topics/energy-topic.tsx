import {
	comparisonNeeds,
	energyCompared,
	formatWh,
	tokensLabel,
	usualRunEnergy,
} from "@nightshift/client";
import { Badge } from "@nightshift/ui/components/badge";
import { useQuery } from "@tanstack/react-query";
import { CpuIcon, SparklesIcon, ZapIcon } from "lucide-react";
import type { RunDetail } from "@/shared/api";
import { runEnergyQueries } from "../queries";
import { ItemRow, Topic } from "./topic";

export function EnergyTopic({ run }: { run: RunDetail }) {
	const energy = useQuery(
		runEnergyQueries.energy(run.id, run.endedAt === null),
	).data;
	if (!energy) return null;
	const computer = run.metrics.computer;
	const tokens = tokensLabel(run.metrics.tokens);
	const compared = energyCompared(energy.position);
	return (
		<Topic
			icon={ZapIcon}
			title="Energy"
			summary={`≈ ${formatWh(energy.wh)}${compared ? ` · ${compared}` : ""}`}
		>
			{computer ? (
				<ItemRow
					icon={CpuIcon}
					title={run.device.name ?? "This computer"}
					trail={
						<>
							<Badge variant="outline">
								{computer.kind === "measured" ? "Measured" : "From CPU time"}
							</Badge>
							<span className="text-foreground tabular-nums">
								{computer.kind === "measured" ? "" : "≈ "}
								{formatWh(computer.wh)}
							</span>
						</>
					}
				/>
			) : null}
			<ItemRow
				icon={SparklesIcon}
				title={tokens ? `Models · ${tokens}` : "Models"}
				trail={
					<>
						<Badge
							variant="outline"
							className="border-status-waiting/40 text-status-waiting"
						>
							Estimate
						</Badge>
						<span className="text-foreground tabular-nums">
							≈ {formatWh(energy.modelsWh)}
						</span>
					</>
				}
			/>
			<p className="px-2 text-xs text-muted-foreground">
				{[
					usualRunEnergy(energy),
					comparisonNeeds(energy),
					"The model figure comes from public studies, not a meter.",
				]
					.filter((line) => line !== null)
					.join(" ")}
			</p>
		</Topic>
	);
}
