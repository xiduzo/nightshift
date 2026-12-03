import { HourglassIcon, LeafIcon } from "lucide-react";
import type { RunDetail } from "@/shared/api";
import { formatDuration, formatTime } from "@/shared/format";
import { LocalTime } from "@/shared/time";
import { RunLeases } from "./run-leases";
import { ItemRow, Topic } from "./topic";

const START_WAIT_MS = 60_000;

export function startWait(
	run: Pick<RunDetail, "trigger" | "createdAt">,
): { from: number; ms: number } | null {
	if (run.trigger.kind === "manual") return null;
	const ms = run.createdAt - run.trigger.at;
	return ms >= START_WAIT_MS ? { from: run.trigger.at, ms } : null;
}

export function hasWaits(run: RunDetail): boolean {
	return startWait(run) !== null || run.leases.length > 0;
}

export function WaitsTopic({ run }: { run: RunDetail }) {
	const start = startWait(run);
	if (!hasWaits(run)) return null;
	const waiting = run.leases.filter((lease) => lease.state === "waiting");
	return (
		<Topic
			icon={HourglassIcon}
			title={waiting.length > 0 ? "Waits" : "Waited"}
			count={run.leases.length + (start ? 1 : 0)}
			badge={
				waiting.length > 0 ? { label: "waits now", tone: "warn" } : undefined
			}
		>
			{start ? (
				<ItemRow
					icon={run.hour?.cleaner ? LeafIcon : HourglassIcon}
					title={
						<>
							{run.trigger.kind === "webhook" ? "Webhook" : "Schedule"} at{" "}
							<LocalTime at={start.from}>{formatTime(start.from)}</LocalTime> ·
							waited {formatDuration(start.ms)}
						</>
					}
					place={
						<>
							Started at{" "}
							<LocalTime at={run.createdAt}>
								{formatTime(run.createdAt)}
							</LocalTime>
							{run.hour?.cleaner
								? `, in a cleaner hour · ${Math.round(run.hour.share)}% sun and wind.`
								: "."}
						</>
					}
				/>
			) : null}
			<RunLeases run={run} />
		</Topic>
	);
}
