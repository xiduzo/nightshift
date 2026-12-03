import { walkerName } from "@nightshift/client";
import { Button } from "@nightshift/ui/components/button";
import { ArrowRightLeftIcon, MonitorIcon } from "lucide-react";
import type { RunDetail } from "@/shared/api";
import { formatTime } from "@/shared/format";
import { LocalTime } from "@/shared/time";
import { ItemRow, Topic } from "./topic";

export function MovesTopic({
	run,
	onShowStep,
}: {
	run: RunDetail;
	onShowStep: (stepId: string) => void;
}) {
	if (run.handOffs.length === 0) return null;
	return (
		<Topic icon={ArrowRightLeftIcon} title="Moves" count={run.handOffs.length}>
			{[...run.handOffs].reverse().map((move) => (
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
			))}
		</Topic>
	);
}
