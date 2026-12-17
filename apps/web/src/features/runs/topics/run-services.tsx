import { Button } from "@nightshift/ui/components/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@nightshift/ui/components/collapsible";
import {
	Item,
	ItemActions,
	ItemContent,
	ItemDescription,
	ItemGroup,
	ItemMedia,
	ItemTitle,
} from "@nightshift/ui/components/item";
import { ScrollArea } from "@nightshift/ui/components/scroll-area";
import { cn } from "@nightshift/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { ScrollTextIcon } from "lucide-react";
import { useState } from "react";

import type { RunDetail } from "@/shared/api";
import { formatRelative } from "@/shared/format";
import { LocalTime } from "@/shared/time";
import { runQueries } from "../queries";

type RunService = RunDetail["services"][number];

export function RunServices({ run }: { run: RunDetail }) {
	if (run.services.length === 0) return null;
	return (
		<ItemGroup className="gap-1.5">
			{run.services.map((service) => (
				<ServiceRow
					key={`${service.scopeKey}/${service.nodeId}`}
					runId={run.id}
					service={service}
				/>
			))}
		</ItemGroup>
	);
}

function ServiceRow({
	runId,
	service,
}: {
	runId: string;
	service: RunService;
}) {
	const [open, setOpen] = useState(false);
	const running = service.state === "running";
	const log = useQuery({
		...runQueries.serviceLog(runId, service, running && open),
		enabled: open,
	});
	const since = (
		<LocalTime at={service.since}>{formatRelative(service.since)}</LocalTime>
	);
	return (
		<Collapsible open={open} onOpenChange={setOpen}>
			<Item variant="muted" size="sm">
				<ItemMedia>
					<span
						className={cn(
							"size-2 rounded-full",
							running ? "bg-status-finished" : "bg-muted-foreground/50",
						)}
						aria-hidden="true"
					/>
				</ItemMedia>
				<ItemContent className="min-w-0">
					<ItemTitle className="w-full min-w-0">
						<span className="truncate font-mono">{service.nodeId}</span>
					</ItemTitle>
					<ItemDescription className="text-xs">
						{running ? (
							<>
								Started {since}. It stops when the run{" "}
								{service.section === null
									? "ends"
									: `leaves the Section ${service.section}`}
								.
							</>
						) : (
							<>Started {since}. It stopped when the run ended.</>
						)}
					</ItemDescription>
				</ItemContent>
				<ItemActions className="gap-1">
					<span
						className={cn(
							"text-xs",
							running ? "text-status-finished" : "text-muted-foreground",
						)}
					>
						{running ? "Running" : "Stopped"}
					</span>
					<CollapsibleTrigger
						render={
							<Button
								variant="ghost"
								size="icon-xs"
								aria-label={
									open
										? `Hide the log of ${service.nodeId}`
										: `Show the log of ${service.nodeId}`
								}
							/>
						}
					>
						<ScrollTextIcon aria-hidden="true" />
					</CollapsibleTrigger>
				</ItemActions>
			</Item>
			<CollapsibleContent>
				<ScrollArea className="mt-1.5 h-64 rounded-md border bg-muted/40">
					<pre className="p-3 font-mono text-xs break-words whitespace-pre-wrap">
						{log.isPending
							? "Loading the log…"
							: log.data?.text
								? log.data.text
								: "No log on this computer. The service printed nothing yet, or its run runs on another computer."}
					</pre>
				</ScrollArea>
			</CollapsibleContent>
		</Collapsible>
	);
}
