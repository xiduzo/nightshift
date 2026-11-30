import { type StatusKey, statusOf } from "@nightshift/client";
import { Badge } from "@nightshift/ui/components/badge";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nightshift/ui/components/tooltip";
import { cn } from "@nightshift/ui/lib/utils";
import {
	CircleAlertIcon,
	CircleCheckIcon,
	CircleDashedIcon,
	CircleStopIcon,
	CircleXIcon,
	HourglassIcon,
	LoaderCircleIcon,
	type LucideIcon,
	MoonIcon,
} from "lucide-react";

import type { RunStatus, RunSummary } from "@/shared/api";

const STATUS: Record<StatusKey, { icon: LucideIcon; className: string }> = {
	running: {
		icon: LoaderCircleIcon,
		className:
			"border-status-running/40 bg-status-running/10 text-status-running [&>svg]:animate-spin motion-reduce:[&>svg]:animate-none",
	},
	waiting: {
		icon: HourglassIcon,
		className:
			"border-status-waiting/40 bg-status-waiting/10 text-status-waiting",
	},
	sleeping: {
		icon: MoonIcon,
		className:
			"border-status-sleeping/40 bg-status-sleeping/10 text-status-sleeping",
	},
	finished: {
		icon: CircleCheckIcon,
		className:
			"border-status-finished/40 bg-status-finished/10 text-status-finished",
	},
	stopped: {
		icon: CircleStopIcon,
		className:
			"border-status-stopped/40 bg-status-stopped/10 text-status-stopped",
	},
	failed: {
		icon: CircleXIcon,
		className: "border-status-failed/40 bg-status-failed/10 text-status-failed",
	},
	interrupted: {
		icon: CircleAlertIcon,
		className:
			"border-status-interrupted/40 bg-status-interrupted/10 text-status-interrupted",
	},
	"nothing-to-do": {
		icon: CircleDashedIcon,
		className: "border-border bg-muted text-muted-foreground",
	},
};

function statusLook(status: RunStatus, result: RunSummary["result"]) {
	const { key, word } = statusOf({ status, result });
	return { ...STATUS[key], label: word };
}

export function RunStatusBadge({
	status,
	result = null,
	className,
}: {
	status: RunStatus;
	result?: RunSummary["result"];
	className?: string;
}) {
	const {
		icon: Icon,
		className: statusClassName,
		label,
	} = statusLook(status, result);
	return (
		<Badge variant="outline" className={cn(statusClassName, className)}>
			<Icon aria-hidden="true" />
			{label}
		</Badge>
	);
}

export function RunStatusIcon({
	status,
	result = null,
	className,
	context,
}: {
	status: RunStatus;
	result?: RunSummary["result"];
	className?: string;
	context?: { before?: string; after?: string };
}) {
	const {
		icon: Icon,
		className: statusClassName,
		label,
	} = statusLook(status, result);
	const hover = [context?.before, label, context?.after]
		.filter(Boolean)
		.join(" · ");
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<span
						className={cn(
							"relative z-10 flex shrink-0 [&>svg]:size-4",
							statusClassName,
							"border-0 bg-transparent",
							className,
						)}
					/>
				}
			>
				<Icon aria-hidden="true" />
				<span className="sr-only">{hover}</span>
			</TooltipTrigger>
			<TooltipContent>{hover}</TooltipContent>
		</Tooltip>
	);
}
