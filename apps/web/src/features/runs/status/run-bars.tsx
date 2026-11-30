import { type StatusKey, statusOf } from "@nightshift/client";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nightshift/ui/components/tooltip";
import { cn } from "@nightshift/ui/lib/utils";
import { Link } from "@tanstack/react-router";

import type { RunStatus, RunSummary } from "@/shared/api";

const BAR: Record<StatusKey, string> = {
	running: "bg-status-running motion-safe:animate-pulse",
	waiting: "bg-status-waiting",
	sleeping: "bg-status-sleeping",
	finished: "bg-status-finished",
	stopped: "bg-status-stopped",
	failed: "bg-status-failed",
	interrupted: "bg-status-interrupted",
	"nothing-to-do": "bg-muted-foreground/30",
};

export type RunBar = {
	runId: string;
	status: RunStatus;
	result?: RunSummary["result"];
	hint?: string;
};

export function RunBars({
	runs,
	className,
}: {
	runs: readonly RunBar[];
	className?: string;
}) {
	return (
		<div className={cn("flex flex-wrap items-center gap-0.75", className)}>
			{runs.map((run, index) => {
				const { key, word } = statusOf(run);
				const hover = [word, run.hint].filter(Boolean).join(" · ");
				return (
					<Tooltip key={`${run.runId}-${index}`}>
						<TooltipTrigger
							render={
								<Link
									to="/runs/$runId"
									params={{ runId: run.runId }}
									onClick={(event) => event.stopPropagation()}
									className={cn(
										"h-4 w-2 rounded-[2px] transition-opacity outline-none hover:opacity-70 focus-visible:ring-2 focus-visible:ring-ring/50",
										BAR[key],
									)}
								/>
							}
						>
							<span className="sr-only">{hover}</span>
						</TooltipTrigger>
						<TooltipContent>{hover}</TooltipContent>
					</Tooltip>
				);
			})}
		</div>
	);
}
