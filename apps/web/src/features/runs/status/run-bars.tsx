import { type StatusKey, statusOf } from "@nightshift/client";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nightshift/ui/components/tooltip";
import { cn } from "@nightshift/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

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
	detail?: ReactNode;
};

export function RunBars({
	runs,
	small,
	className,
}: {
	runs: readonly RunBar[];
	small?: boolean;
	className?: string;
}) {
	return (
		<div
			className={cn(
				"flex flex-wrap items-center",
				small ? "gap-0.5" : "gap-0.75",
				className,
			)}
		>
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
										"transition-opacity outline-none hover:opacity-70 focus-visible:ring-2 focus-visible:ring-ring/50",
										small
											? "h-3 w-[7px] rounded-[1px]"
											: "h-4 w-2 rounded-[2px]",
										BAR[key],
									)}
								/>
							}
						>
							<span className="sr-only">{hover}</span>
						</TooltipTrigger>
						<TooltipContent
							className={cn(run.detail && "flex flex-col items-start gap-1")}
						>
							{run.detail ? (
								<>
									<span className="font-medium">{hover}</span>
									{run.detail}
								</>
							) : (
								hover
							)}
						</TooltipContent>
					</Tooltip>
				);
			})}
		</div>
	);
}
