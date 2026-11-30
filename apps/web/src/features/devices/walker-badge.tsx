import { walkerName } from "@nightshift/client";
import { Badge } from "@nightshift/ui/components/badge";
import { cn } from "@nightshift/ui/lib/utils";
import { MonitorIcon } from "lucide-react";

import type { RunSummary } from "@/shared/api";

export function WalkerBadge({
	walker,
	className,
}: {
	walker: RunSummary["walker"];
	className?: string;
}) {
	if (walker.thisDevice) return null;
	return (
		<Badge
			variant="outline"
			className={cn("shrink-0 text-muted-foreground", className)}
		>
			<MonitorIcon aria-hidden="true" />
			<span className="sr-only">Runs on </span>
			{walkerName(walker)}
		</Badge>
	);
}
