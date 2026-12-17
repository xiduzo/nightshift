import { isTestRun, type RunNow, walkerName } from "@nightshift/client";
import { Badge } from "@nightshift/ui/components/badge";
import { Spinner } from "@nightshift/ui/components/spinner";
import { Link } from "@tanstack/react-router";
import {
	AlarmClockIcon,
	HistoryIcon,
	SendIcon,
	SkipForwardIcon,
} from "lucide-react";
import type { RunDetail } from "@/shared/api";
import { dayWord, formatDayTime, formatTime, hoverTime } from "@/shared/format";
import { LocalTime } from "@/shared/time";
import { TestRunBadge } from "../status";

function runLabel(run: Pick<RunDetail, "flowName" | "title">): {
	name: string;
	label: string | null;
} {
	if (run.flowName === null) return { name: run.title, label: null };
	if (run.title === run.flowName) return { name: run.flowName, label: null };
	const prefix = `${run.flowName} · `;
	return {
		name: run.flowName,
		label: run.title.startsWith(prefix)
			? run.title.slice(prefix.length)
			: run.title,
	};
}

export function RunCrumb({ run }: { run: RunDetail }) {
	const { name, label } = runLabel(run);
	return (
		<span className="flex min-w-0 items-baseline gap-2">
			<span className="shrink-0 font-medium">{name}</span>
			{label ? (
				<span className="min-w-0 truncate text-muted-foreground">{label}</span>
			) : null}
		</span>
	);
}

export function RunMarks({
	run,
	now,
	reconnecting,
}: {
	run: RunDetail;
	now: RunNow;
	reconnecting: boolean;
}) {
	const stoppable = now.allows.stop;
	return (
		<div
			aria-live="polite"
			className="flex min-w-0 flex-wrap items-center gap-2"
		>
			{isTestRun(run) ? <TestRunBadge /> : null}
			{run.keptFrom ? (
				<Badge
					variant="outline"
					render={
						<Link to="/runs/$runId" params={{ runId: run.keptFrom.runId }} />
					}
				>
					<HistoryIcon aria-hidden="true" />
					Started again from the run of{" "}
					<LocalTime at={run.keptFrom.endedAt}>
						{formatDayTime(run.keptFrom.endedAt)}
					</LocalTime>
				</Badge>
			) : null}
			{run.commands.length > 0 ? (
				<Badge
					variant="outline"
					title={`It applies when ${walkerName(run.walker)} is online.`}
				>
					<SendIcon aria-hidden="true" />
					Sent to {walkerName(run.walker)}
				</Badge>
			) : null}
			{stoppable && run.stopAfterStep ? (
				<Badge
					variant="outline"
					className="border-status-stopped/40 text-status-stopped"
					title="The running step finishes, then the run stops."
				>
					<SkipForwardIcon aria-hidden="true" />
					Stops after this step
				</Badge>
			) : null}
			{stoppable && run.stopAt ? (
				<Badge
					variant="outline"
					title={`No new step starts after ${hoverTime(run.stopAt)}.`}
				>
					<AlarmClockIcon aria-hidden="true" />
					Stops {dayWord(run.stopAt)} {formatTime(run.stopAt)}
				</Badge>
			) : null}
			{reconnecting ? (
				<Badge variant="outline" className="text-muted-foreground">
					<Spinner aria-hidden="true" />
					Reconnecting…
				</Badge>
			) : null}
		</div>
	);
}
