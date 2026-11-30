import { isTestRun, walkerName } from "@nightshift/client";
import { Button } from "@nightshift/ui/components/button";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@nightshift/ui/components/empty";
import { Skeleton } from "@nightshift/ui/components/skeleton";
import { Spinner } from "@nightshift/ui/components/spinner";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nightshift/ui/components/tooltip";
import { Link } from "@tanstack/react-router";
import {
	CalendarClockIcon,
	GitBranchIcon,
	HistoryIcon,
	MonitorIcon,
	WebhookIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import type { Project, RunSummary } from "@/shared/api";
import { DataTable, dataTableColumns } from "@/shared/data-table";
import {
	costNote,
	costWithTokens,
	formatDuration,
	formatKnownCost,
	formatRelative,
	formatTime,
	formatTokens,
	hoverTime,
} from "@/shared/format";
import { RunStatusIcon } from "@/shared/run-status";
import { LocalTime } from "@/shared/time";
import { TestRunBadge } from "../status";

export function RunList({
	runs,
	projects,
	isLoading,
	emptyDescription,
	emptyAction,
	pageSize,
	more,
	clockTimes = false,
}: {
	runs: RunSummary[] | undefined;
	projects?: Project[];
	isLoading: boolean;
	emptyDescription: string;
	emptyAction?: ReactNode;
	pageSize?: number;
	more?: { load: () => void; loading: boolean };
	clockTimes?: boolean;
}) {
	if (isLoading) {
		return (
			<div className="flex flex-col gap-2 px-6 py-4">
				<Skeleton className="h-9 w-full" />
				<Skeleton className="h-9 w-full" />
				<Skeleton className="h-9 w-full" />
			</div>
		);
	}

	if (!runs || runs.length === 0) {
		return (
			<Empty>
				<EmptyHeader>
					<EmptyMedia variant="icon">
						<HistoryIcon aria-hidden="true" />
					</EmptyMedia>
					<EmptyTitle>No runs yet</EmptyTitle>
					<EmptyDescription>{emptyDescription}</EmptyDescription>
				</EmptyHeader>
				{emptyAction ? <EmptyContent>{emptyAction}</EmptyContent> : null}
			</Empty>
		);
	}

	const projectNames =
		projects && new Set(runs.map((run) => run.projectId)).size > 1
			? new Map(projects.map((p) => [p.id, p.name]))
			: undefined;

	return (
		<>
			<DataTable
				columns={runColumns(projectNames, clockTimes)}
				data={runs}
				getRowId={(run) => run.id}
				initialSorting={[{ id: "activity", desc: true }]}
				rowClassName={() => "relative"}
				pageSize={pageSize}
			/>
			{more ? (
				<div className="flex justify-center border-t px-6 py-3">
					<Button
						variant="outline"
						size="sm"
						disabled={more.loading}
						onClick={more.load}
					>
						{more.loading ? <Spinner data-icon="inline-start" /> : null}
						Show older runs
					</Button>
				</div>
			) : null}
		</>
	);
}

const column = dataTableColumns<RunSummary>();

function runColumns(
	projectNames: Map<string, string> | undefined,
	clockTimes: boolean,
) {
	const projectOf = (run: RunSummary) =>
		projectNames
			? (projectNames.get(run.projectId) ?? "Unknown project")
			: null;
	return column.columns([
		column.accessor("title", {
			header: "Run",
			cell: ({ row }) => (
				<RunTitle run={row.original} projectName={projectOf(row.original)} />
			),
			meta: {
				headClassName: "pl-6",
				cellClassName: "w-full max-w-0 py-2.5 pl-6",
			},
		}),
		column.accessor("lastActivityAt", {
			id: "activity",
			header: () => <span className="sr-only">Details</span>,
			cell: ({ row }) => (
				<>
					<RunFacts run={row.original} />
					<p className="mt-0.5 text-right text-xs whitespace-nowrap text-muted-foreground">
						<LastActive run={row.original} clock={clockTimes} />
						<Took run={row.original} />
					</p>
				</>
			),
			meta: {
				headClassName: "w-0 pr-6",
				cellClassName: "w-0 py-2.5 pr-6 align-top",
			},
		}),
	]);
}

function RunTitle({
	run,
	projectName,
}: {
	run: RunSummary;
	projectName: string | null;
}) {
	const context = [
		projectName,
		run.flowName === null
			? "Quick run"
			: run.title !== run.flowName
				? run.flowName
				: null,
	].filter((part) => part !== null);
	return (
		<>
			<div className="flex min-w-0 items-center gap-2">
				<RunStatusIcon status={run.status} result={run.result} />
				<Link
					to="/runs/$runId"
					params={{ runId: run.id }}
					className="shrink-0 truncate font-medium outline-none after:absolute after:inset-0 after:rounded-sm focus-visible:after:ring-2 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
				>
					{run.title}
				</Link>
				{context.length > 0 ? (
					<span className="truncate text-xs text-muted-foreground">
						{context.join(" · ")}
					</span>
				) : null}
				{isTestRun(run) ? <TestRunBadge /> : null}
				{run.status === "sleeping" && run.wakeAt ? (
					<span className="shrink-0 text-xs text-status-sleeping">
						wakes{" "}
						<LocalTime at={run.wakeAt}>{formatTime(run.wakeAt)}</LocalTime>
					</span>
				) : null}
			</div>
			{run.reason ? (
				<p
					className="mt-0.5 truncate pl-6 text-xs text-muted-foreground"
					title={run.reason}
				>
					{run.reason}
				</p>
			) : null}
		</>
	);
}

function RunFacts({ run }: { run: RunSummary }) {
	const { trigger } = run;
	const note = costNote(run);
	const tokens = run.metrics.tokens;
	const used = tokens ? tokens.input + tokens.output : 0;
	const costLabel = [
		note ?? "What the run cost.",
		tokens && used > 0
			? `${formatTokens(used)} tokens: ${formatTokens(tokens.input)} in, ${formatTokens(tokens.output)} out, ${formatTokens(tokens.cacheRead)} of the input from the cache.`
			: null,
	]
		.filter((part) => part !== null)
		.join(" ");
	return (
		<div className="flex h-5 items-center justify-end gap-1 text-muted-foreground max-sm:hidden">
			{trigger.kind !== "manual" ? (
				<Fact
					label={
						trigger.kind === "webhook"
							? `Started by a webhook of the schedule ${trigger.scheduleId}, at ${hoverTime(trigger.at)}`
							: `Started by the schedule ${trigger.scheduleId}, for ${hoverTime(trigger.at)}`
					}
					copy={{ what: "schedule ID", value: trigger.scheduleId }}
				>
					{trigger.kind === "webhook" ? <WebhookIcon /> : <CalendarClockIcon />}
				</Fact>
			) : null}
			{run.device.thisDevice ? null : (
				<Fact
					label={`Runs on ${walkerName(run.device)}`}
					copy={{ what: "device name", value: walkerName(run.device) }}
				>
					<MonitorIcon />
				</Fact>
			)}
			{run.costUsd > 0 || note ? (
				<Fact
					label={costLabel}
					copy={{ what: "cost", value: formatKnownCost(run) }}
				>
					<span
						className={
							note
								? "text-sm tabular-nums underline decoration-dotted underline-offset-4"
								: "text-sm tabular-nums"
						}
					>
						{costWithTokens(formatKnownCost(run), tokens)}
					</span>
				</Fact>
			) : null}
			{run.branch ? (
				<Fact
					label={`Branch ${run.branch}`}
					copy={{ what: "branch name", value: run.branch }}
				>
					<GitBranchIcon />
				</Fact>
			) : null}
		</div>
	);
}

function Fact({
	label,
	copy,
	children,
}: {
	label: string;
	copy: { what: string; value: string };
	children: ReactNode;
}) {
	const onClick = async () => {
		try {
			await navigator.clipboard.writeText(copy.value);
			toast.success(`Copied the ${copy.what}.`);
		} catch {
			toast.error("Could not copy.");
		}
	};
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<button
						type="button"
						onClick={onClick}
						className="relative z-10 flex cursor-copy items-center rounded-sm p-0.5 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 [&>svg]:size-3.5"
					/>
				}
			>
				{children}
				<span className="sr-only">
					{label}. Copy the {copy.what}.
				</span>
			</TooltipTrigger>
			<TooltipContent>{label}</TooltipContent>
		</Tooltip>
	);
}

function LastActive({ run, clock }: { run: RunSummary; clock: boolean }) {
	const at = run.lastActivityAt;
	return (
		<LocalTime at={at}>{clock ? formatTime(at) : formatRelative(at)}</LocalTime>
	);
}

function Took({ run }: { run: RunSummary }) {
	const length =
		run.metrics.wallMs ??
		(run.endedAt === null ? null : run.endedAt - run.createdAt);
	if (length === null) return null;
	return <span title="How long the run took"> · {formatDuration(length)}</span>;
}
