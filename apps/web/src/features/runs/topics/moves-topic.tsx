import { walkerName } from "@nightshift/client";
import { Button } from "@nightshift/ui/components/button";
import { MonitorIcon } from "lucide-react";
import type { RunDetail } from "@/shared/api";
import { formatTime } from "@/shared/format";
import { LocalTime } from "@/shared/time";
import { ItemRow } from "./topic";

export function MovesList({
	run,
	onShowStep,
}: {
	run: RunDetail;
	onShowStep: (stepId: string) => void;
}) {
	return [...run.handOffs].reverse().map((move) => (
		<ItemRow
			key={`${move.at}-${move.to.id}`}
			icon={MonitorIcon}
			title={`To ${walkerName(move.to)}`}
			place={
				<>
					from {walkerName(move.from)} ·{" "}
					<span className="font-mono">{move.commit.slice(0, 7)}</span> ·{" "}
					<LocalTime at={move.at}>{formatTime(move.at)}</LocalTime>
				</>
			}
			trail={
				move.stepId ? (
					<Button
						variant="link"
						size="xs"
						className="h-auto px-0"
						onClick={() => onShowStep(move.stepId as string)}
					>
						Show step
					</Button>
				) : undefined
			}
		/>
	));
}
