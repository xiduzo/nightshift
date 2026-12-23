import { type FlowWatch, signalTitle } from "@nightshift/client";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@nightshift/ui/components/collapsible";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@nightshift/ui/components/empty";
import { Skeleton } from "@nightshift/ui/components/skeleton";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nightshift/ui/components/tooltip";
import { cn } from "@nightshift/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import { ArrowDownIcon, ArrowUpIcon, ChevronRightIcon } from "lucide-react";
import { memo, useState } from "react";
import type { ProjectDetails } from "@/features/projects";
import type { DayRange, FlowHealthRow } from "@/shared/api";
import { formatRelative, useNow } from "@/shared/format";
import { LocalTime } from "@/shared/time";
import { CleanerShare } from "./energy-cells";
import { LastRuns } from "./flow-cells";
import { FlowChanges } from "./flow-changes";
import { Predictability } from "./predictability";
import { LevelBadge, SignalIcon } from "./watch-parts";

const GRID =
	"grid grid-cols-[0.875rem_minmax(12rem,1fr)_minmax(9rem,15rem)_8.5rem_minmax(18rem,1fr)] items-center gap-4 px-4";

export function FlowRows({
	project,
	rows,
	range,
}: {
	project: ProjectDetails;
	rows: FlowHealthRow[] | undefined;
	range: DayRange;
}) {
	const now = useNow(60_000);
	const [openName, setOpenName] = useState<string>();
	const sorted = rows;

	if (!sorted) {
		return (
			<div className="flex flex-col gap-2 px-4 py-4">
				<Skeleton className="h-12 w-full" />
				<Skeleton className="h-12 w-full" />
			</div>
		);
	}
	if (sorted.length === 0) {
		return (
			<Empty>
				<EmptyHeader>
					<EmptyTitle>No flow yet</EmptyTitle>
					<EmptyDescription>
						Add a flow, then come back here after its first runs.
					</EmptyDescription>
				</EmptyHeader>
			</Empty>
		);
	}

	return (
		<div className="overflow-x-auto">
			<div className="min-w-[58rem]">
				<div
					className={cn(
						GRID,
						"border-b py-2 text-xs font-medium text-muted-foreground",
					)}
				>
					<span />
					<span>Flow</span>
					<span>Last runs</span>
					<span>Needed you without a plan</span>
					<span>
						Predictability{" "}
						<span className="font-normal text-muted-foreground/70">
							time · cost · ≈ energy
						</span>
					</span>
				</div>
				{sorted.map((row) => (
					<FlowRow
						key={row.name}
						project={project}
						row={row}
						range={range}
						open={row.runs > 0 && openName === row.name}
						onOpen={setOpenName}
						since={
							row.watch.level
								? formatRelative(row.watch.level.since, now)
								: null
						}
						lastRun={row.last ? formatRelative(row.last.startedAt, now) : null}
					/>
				))}
			</div>
		</div>
	);
}

const FlowRow = memo(function FlowRow({
	project,
	row,
	range,
	open,
	onOpen,
	since,
	lastRun,
}: {
	project: ProjectDetails;
	row: FlowHealthRow;
	range: DayRange;
	open: boolean;
	onOpen: (name: string | undefined) => void;
	since: string | null;
	lastRun: string | null;
}) {
	const opens = row.runs > 0;
	const cells = (
		<>
			{opens ? (
				<ChevronRightIcon
					className={cn(
						"size-4 text-muted-foreground transition-transform",
						open && "rotate-90",
					)}
					aria-hidden="true"
				/>
			) : (
				<span />
			)}
			<span className="flex min-w-0 flex-col items-start gap-1">
				<span className="flex max-w-full items-center gap-1.5">
					<Link
						to="/projects/$projectId/flows/$name"
						params={{ projectId: project.id, name: row.name }}
						onClick={(event) => event.stopPropagation()}
						className="min-w-0 truncate font-mono font-semibold outline-none hover:underline focus-visible:underline"
					>
						{row.name}
					</Link>
					{row.watch.signals.map((signal) => (
						<Tooltip key={signal.kind}>
							<TooltipTrigger render={<span className="shrink-0" />}>
								<SignalIcon signal={signal} />
								<span className="sr-only">{signalTitle(signal)}</span>
							</TooltipTrigger>
							<TooltipContent>{signalTitle(signal)}</TooltipContent>
						</Tooltip>
					))}
				</span>
				<LevelLine watch={row.watch} since={since} />
			</span>
			<span className="flex flex-col gap-1">
				<LastRuns row={row} lastRun={lastRun} />
				{row.rate !== null || row.cleaner ? (
					<span className="flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground tabular-nums">
						{row.rate !== null ? <span>{row.rate}% finished</span> : null}
						{row.rate !== null && row.cleaner ? <span>·</span> : null}
						<CleanerShare cleaner={row.cleaner} />
					</span>
				) : null}
			</span>
			<NeededCell watch={row.watch} />
			<Predictability row={row} />
		</>
	);
	if (!opens) {
		return (
			<div className={cn(GRID, "border-b py-3.5 text-sm last:border-b-0")}>
				{cells}
			</div>
		);
	}
	return (
		<Collapsible
			open={open}
			onOpenChange={(next) => onOpen(next ? row.name : undefined)}
			className="border-b last:border-b-0"
		>
			<CollapsibleTrigger
				nativeButton={false}
				render={<div />}
				className={cn(
					GRID,
					"w-full cursor-pointer py-3.5 text-left text-sm outline-none hover:bg-muted/50 focus-visible:bg-muted/50",
				)}
			>
				{cells}
			</CollapsibleTrigger>
			<CollapsibleContent>
				{open ? (
					<FlowChanges project={project} row={row} range={range} />
				) : null}
			</CollapsibleContent>
		</Collapsible>
	);
});

function LevelLine({
	watch,
	since,
}: {
	watch: FlowWatch;
	since: string | null;
}) {
	if (!watch.level) {
		return (
			<span className="text-xs text-muted-foreground">
				Too few runs for a level
			</span>
		);
	}
	return (
		<span className="flex items-center gap-2 text-xs text-muted-foreground">
			<LevelBadge level={watch.level.level} />
			<LocalTime at={watch.level.since}>since {since}</LocalTime>
		</span>
	);
}

export function Against({ now, before }: { now: number; before: number }) {
	if (now === before) {
		return <span className="text-xs text-muted-foreground">as before</span>;
	}
	const Icon = now > before ? ArrowUpIcon : ArrowDownIcon;
	return (
		<span
			className={cn(
				"inline-flex items-center gap-0.5 text-xs",
				now < before ? "text-status-finished" : "text-status-failed",
			)}
		>
			<Icon className="size-3" aria-hidden="true" />
			from {before}
		</span>
	);
}

function NeededCell({ watch }: { watch: FlowWatch }) {
	const { attention } = watch;
	return (
		<Tooltip>
			<TooltipTrigger
				render={<span className="flex w-fit items-baseline gap-2" />}
			>
				<span className="font-semibold tabular-nums">
					{attention.unplanned}
				</span>
				<Against
					now={attention.unplanned}
					before={attention.before.unplanned}
				/>
			</TooltipTrigger>
			<TooltipContent className="flex flex-col items-start gap-0.5">
				<span>
					{attention.unplanned} {attention.unplanned === 1 ? "time" : "times"}{" "}
					without a plan.
				</span>
				<span>
					{attention.planned} {attention.planned === 1 ? "time" : "times"} as
					planned.
				</span>
			</TooltipContent>
		</Tooltip>
	);
}
