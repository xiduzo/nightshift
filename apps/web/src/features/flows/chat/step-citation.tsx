import { Button } from "@nightshift/ui/components/button";
import {
	HoverCard,
	HoverCardContent,
	HoverCardTrigger,
} from "@nightshift/ui/components/hover-card";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { stepGist, WorkTime } from "@/features/runs/flows-port";
import type { RunStatus, StepSummary } from "@/shared/api";
import { formatStepUsage } from "@/shared/format";
import { hasCost } from "../node-kinds";
import { OutcomeBadge, stepState } from "../outcomes";

export function StepCitation({
	runId,
	runStatus,
	step,
	children,
}: {
	runId: string;
	runStatus: RunStatus | undefined;
	step: StepSummary | undefined;
	children: ReactNode;
}) {
	if (!step) return <>{children}</>;
	const gist = stepGist(step);
	const target = (
		<Link to="/runs/$runId" params={{ runId }} search={{ step: step.id }} />
	);
	return (
		<HoverCard>
			<HoverCardTrigger
				delay={10}
				closeDelay={100}
				render={
					<Button
						variant="secondary"
						size="xs"
						nativeButton={false}
						className="max-w-48 align-baseline font-mono"
						render={target}
					/>
				}
			>
				<span className="truncate">{step.nodeId}</span>
			</HoverCardTrigger>
			<HoverCardContent className="flex w-64 flex-col gap-1">
				<div className="flex min-w-0 items-center justify-between gap-2">
					<span className="truncate font-mono font-medium">{step.nodeId}</span>
					<OutcomeBadge
						state={stepState(step, runStatus)}
						className="shrink-0"
					/>
				</div>
				<p className="text-xs text-muted-foreground tabular-nums">
					{step.visit > 1 ? `Visit ${step.visit} · ` : null}
					<WorkTime steps={[step]} start={step.startedAt} />
					{hasCost(step) ? ` · ${formatStepUsage(step)}` : null}
				</p>
				{gist ? <p className="line-clamp-3 text-xs">{gist}</p> : null}
			</HoverCardContent>
		</HoverCard>
	);
}
