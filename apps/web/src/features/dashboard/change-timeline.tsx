import { changeSummary, type FlowChanges } from "@nightshift/client";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nightshift/ui/components/tooltip";
import { cn } from "@nightshift/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import { memo, type ReactNode } from "react";
import { formatCost, formatRelative } from "@/shared/format";
import type { Lens } from "./before-after";

function Mark({
	at,
	tone,
	lens,
	chosen,
	onLens,
	tip,
}: {
	at: string;
	tone: string;
	lens: string | null;
	chosen: boolean;
	onLens: (key: string) => void;
	tip: ReactNode;
}) {
	const line = (
		<span
			className={cn(
				"mx-auto block h-full rounded-full",
				tone,
				chosen ? "w-1" : "w-0.5",
			)}
		/>
	);
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					lens ? (
						<button
							type="button"
							aria-pressed={chosen}
							onClick={() => onLens(lens)}
							className="absolute inset-y-1 z-10 w-3 -translate-x-1/2 cursor-pointer rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
							style={{ left: at }}
						>
							{line}
						</button>
					) : (
						<span
							className="absolute inset-y-1 w-0.5 -translate-x-1/2"
							style={{ left: at }}
						>
							{line}
						</span>
					)
				}
			/>
			<TooltipContent className="flex max-w-80 flex-col items-start">
				{tip}
				{lens && !chosen ? (
					<span className="text-muted-foreground">Click to compare</span>
				) : null}
			</TooltipContent>
		</Tooltip>
	);
}

const RunDot = memo(function RunDot({
	run,
	left,
	when,
}: {
	run: FlowChanges["runs"][number];
	left: string;
	when: string;
}) {
	const words = `${run.finished ? "Finished" : "Did not finish"} ${when}`;
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Link
						to="/runs/$runId"
						params={{ runId: run.runId }}
						aria-label={words}
						className={cn(
							"absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring",
							run.finished ? "bg-status-finished" : "bg-status-failed",
							run.unplanned > 0 &&
								"ring-2 ring-status-waiting ring-offset-1 ring-offset-background",
						)}
						style={{ left }}
					/>
				}
			/>
			<TooltipContent className="flex flex-col items-start">
				<span>{words}</span>
				<span>{formatCost(run.costUsd)}</span>
				{run.unplanned > 0 ? (
					<span>Needed you {run.unplanned}× without a plan</span>
				) : null}
			</TooltipContent>
		</Tooltip>
	);
});

export function ChangeTimeline({
	changes,
	now,
	lens,
	onLens,
}: {
	changes: FlowChanges;
	now: number;
	lens: Lens;
	onLens: (key: string) => void;
}) {
	const { from, split, to } = changes.window;
	const span = Math.max(to - from, 1);
	const x = (at: number) =>
		`${Math.min(Math.max(((at - from) / span) * 100, 0), 100)}%`;
	const lastFirstAt = changes.lastChange?.change.firstAt ?? null;
	return (
		<div className="flex flex-col gap-1">
			<div className="relative h-12 overflow-hidden rounded-md border bg-background">
				<div
					className="absolute inset-y-0 left-0 bg-muted/60"
					style={{ width: x(split) }}
				/>
				<div
					className="absolute inset-y-0 right-0 border-l border-status-running/40 bg-status-running/10"
					style={{ left: x(lens.since) }}
				/>
				<div className="absolute inset-x-0 top-1/2 h-px bg-border" />
				{changes.changes.map((change) => {
					const key = change.firstAt === lastFirstAt ? "change" : null;
					return (
						<Mark
							key={change.firstAt}
							at={x(change.at)}
							tone="bg-status-running"
							lens={key}
							chosen={key !== null && lens.key === key}
							onLens={onLens}
							tip={
								<>
									<span>
										You changed the flow {formatRelative(change.at, now)}
									</span>
									<span className="text-muted-foreground">
										{changeSummary(change)}
										{change.saves > 1 ? ` · ${change.saves} saves` : ""}
									</span>
								</>
							}
						/>
					);
				})}
				{changes.notes.map((note) => (
					<Mark
						key={note.id}
						at={x(note.since)}
						tone="bg-status-waiting"
						lens={note.id}
						chosen={lens.key === note.id}
						onLens={onLens}
						tip={
							<>
								<span>
									Agents first got a kept note {formatRelative(note.since, now)}
								</span>
								<span className="text-muted-foreground">{note.text}</span>
							</>
						}
					/>
				))}
				{changes.runs.map((run) => (
					<RunDot
						key={run.runId}
						run={run}
						left={x(run.startedAt)}
						when={formatRelative(run.startedAt, now)}
					/>
				))}
			</div>
			<div className="relative h-4 text-xs text-muted-foreground">
				<span className="absolute left-0">{changes.range * 2} days ago</span>
				<span className="absolute -translate-x-1/2" style={{ left: x(split) }}>
					{changes.range} days ago
				</span>
				<span className="absolute right-0">Now</span>
			</div>
			<div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
				<span className="flex items-center gap-1.5">
					<span className="size-2 rounded-full bg-status-finished" />
					Finished
				</span>
				<span className="flex items-center gap-1.5">
					<span className="size-2 rounded-full bg-status-failed" />
					Did not finish
				</span>
				<span className="flex items-center gap-1.5">
					<span className="size-2 rounded-full ring-2 ring-status-waiting" />
					Needed you without a plan
				</span>
				<span className="flex items-center gap-1.5">
					<span className="h-3 w-0.5 rounded-full bg-status-running" />
					You changed the flow
				</span>
				{changes.notes.length > 0 ? (
					<span className="flex items-center gap-1.5">
						<span className="h-3 w-0.5 rounded-full bg-status-waiting" />
						Agents first got a kept note
					</span>
				) : null}
			</div>
		</div>
	);
}
