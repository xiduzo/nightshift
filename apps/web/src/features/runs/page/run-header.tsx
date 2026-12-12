import {
	isTestRun,
	type RunNow,
	tokensLabel,
	walkerName,
} from "@nightshift/client";
import { Badge } from "@nightshift/ui/components/badge";
import { Skeleton } from "@nightshift/ui/components/skeleton";
import { Spinner } from "@nightshift/ui/components/spinner";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nightshift/ui/components/tooltip";
import { Link } from "@tanstack/react-router";
import {
	AlarmClockIcon,
	HistoryIcon,
	SendIcon,
	SkipForwardIcon,
	WorkflowIcon,
} from "lucide-react";
import { WalkerBadge } from "@/features/devices";
import type { RunDetail, StepSummary } from "@/shared/api";
import { dayWord, formatDayTime, formatTime, hoverTime } from "@/shared/format";
import { RunStatusBadge } from "@/shared/run-status";
import { LocalTime } from "@/shared/time";
import { CostText, RunEnergy, TestRunBadge, useWorkTime } from "../status";

const NO_STEPS: StepSummary[] = [];

export function RunTitle({
	run,
	steps,
}: {
	run: RunDetail;
	steps: StepSummary[] | null;
}) {
	const time = useWorkTime(steps ?? NO_STEPS, run.createdAt);
	const tokens = tokensLabel(run.metrics.tokens);

	return (
		<div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 px-3 pt-3 lg:px-5 lg:pt-4">
			<h1 className="min-w-0 truncate text-lg font-semibold tracking-tight">
				{run.title}
			</h1>
			{steps === null ? (
				<Skeleton className="ml-auto h-5 w-40" />
			) : (
				<p className="ml-auto shrink-0 text-sm text-muted-foreground tabular-nums">
					{time.waited || time.slept ? (
						<Tooltip>
							<TooltipTrigger render={<span />}>
								<span className="sr-only">Worked for </span>
								{time.active}
								<span className="sr-only">
									{time.waited ? `, waited for you ${time.waited}` : ""}
									{time.slept ? `, slept ${time.slept}` : ""}
								</span>
							</TooltipTrigger>
							<TooltipContent>
								Worked {time.active}
								{time.waited ? ` · waited for you ${time.waited}` : ""}
								{time.slept ? ` · slept ${time.slept}` : ""} · open {time.open}
							</TooltipContent>
						</Tooltip>
					) : (
						<>
							<span className="sr-only">Ran for </span>
							{time.active}
						</>
					)}
					<span aria-hidden="true"> · </span>
					{tokens ? (
						<>
							{tokens}
							<span aria-hidden="true"> · </span>
						</>
					) : null}
					<span className="sr-only">cost </span>
					<CostText cost={run} />
					{run.endedAt === null ? null : (
						<RunEnergy runId={run.id} computer={run.metrics.computer} />
					)}
				</p>
			)}
		</div>
	);
}

export function RunBadges({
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
			<Badge variant="outline" className="max-w-64 font-mono">
				<WorkflowIcon aria-hidden="true" />
				<span className="truncate">{run.flowName ?? "Quick run"}</span>
			</Badge>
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
			<WalkerBadge walker={run.device} />
			<RunStatusBadge status={now.status} result={now.result} />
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
