import { tokensLabel } from "@nightshift/client";
import { Badge } from "@nightshift/ui/components/badge";
import { useQuery } from "@tanstack/react-query";
import { CpuIcon, SparklesIcon, ZapIcon } from "lucide-react";
import { orpc, type RunDetail } from "@/shared/api";
import { formatWh } from "@/shared/energy";
import { comparedWords } from "../status";
import { ItemRow, Topic } from "./topic";

export function EnergyTopic({ run }: { run: RunDetail }) {
	const energy = useQuery({
		...orpc.dashboard.runEnergy.queryOptions({ input: { runId: run.id } }),
		staleTime: run.endedAt === null ? 15_000 : 60_000,
		meta: { quietErrors: true },
	}).data;
	if (!energy) return null;
	const computer = run.metrics.computer;
	const modelsWh = Math.max(0, energy.wh - (computer?.wh ?? 0));
	const tokens = tokensLabel(run.metrics.tokens);
	const compared = comparedWords(energy);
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
							≈ {formatWh(modelsWh)}
						</span>
					</>
				}
			/>
			<p className="px-2 text-xs text-muted-foreground">
				{energy.usual === null
					? `A comparison needs 5 finished runs of this flow. ${energy.runs === 1 ? "1 run" : `${energy.runs} runs`} so far.`
					: `A usual run uses ≈ ${formatWh(energy.usual)}, from ${energy.runs} finished runs.`}{" "}
				The model figure comes from public studies, not a meter.
			</p>
		</Topic>
	);
}
