import { deadlineWhen, now } from "@nightshift/client";
import { cn } from "@nightshift/ui/lib/utils";
import { AlarmClockIcon } from "lucide-react";
import { outcomeLabel } from "@/features/flows";
import type { OpenGate } from "@/shared/api";
import { LocalTime } from "@/shared/time";

export function GateDeadline({
	deadline,
	className,
}: {
	deadline: OpenGate["deadline"];
	className?: string;
}) {
	if (!deadline) return null;
	const { time, day } = deadlineWhen(deadline.at, now());
	return (
		<p
			className={cn(
				"flex items-start gap-1.5 text-xs leading-snug text-muted-foreground",
				className,
			)}
		>
			<AlarmClockIcon className="mt-px size-3.5 shrink-0" aria-hidden="true" />
			<span>
				Answer before{" "}
				<LocalTime
					at={deadline.at}
					className="font-medium text-foreground tabular-nums"
				>
					{time}
				</LocalTime>
				{day}. Then Night Shift picks{" "}
				<span className="font-mono font-medium text-foreground">
					{outcomeLabel(deadline.choose)}
				</span>
				.
			</span>
		</p>
	);
}
