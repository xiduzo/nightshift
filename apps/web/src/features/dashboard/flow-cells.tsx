import { RunBars } from "@/features/runs";
import type { FlowHealthRow } from "@/shared/api";
import {
	costWithTokens,
	formatCost,
	formatDuration,
	formatRelative,
	hoverTime,
} from "@/shared/format";
import { SpreadStrip } from "@/shared/spread-strip";
import { LocalTime } from "@/shared/time";
import { CleanerTicks } from "./energy-cells";
import { LINE, NoLine } from "./line";

export function LastRuns({ row, now }: { row: FlowHealthRow; now: number }) {
	if (!row.last) {
		return <span className="text-xs text-muted-foreground">Never run</span>;
	}
	return (
		<div className="flex flex-col gap-1">
			<div className="flex flex-col gap-0.5">
				<RunBars
					runs={[...row.lastRuns].reverse().map((run) => ({
						runId: run.runId,
						status: run.status,
						hint: hoverTime(run.startedAt),
					}))}
				/>
				<CleanerTicks runs={row.lastRuns} />
			</div>
			<LocalTime
				at={row.last.startedAt}
				className="text-xs text-muted-foreground"
			>
				Last run {formatRelative(row.last.startedAt, now)}
			</LocalTime>
		</div>
	);
}

export function costNotes(row: FlowHealthRow): string[] {
	const { freeRuns, unknownCost, unfinished } = row;
	return [
		freeRuns === 0
			? null
			: freeRuns === 1
				? "The cost does not include 1 finished run that used no agent."
				: `The cost does not include ${freeRuns} finished runs that used no agent.`,
		unknownCost === 0
			? null
			: unknownCost === 1
				? "The cost does not include 1 finished run with an unknown cost."
				: `The cost does not include ${unknownCost} finished runs with an unknown cost.`,
		unfinished.count === 0
			? null
			: `${unfinished.count === 1 ? "1 run that did not finish" : `${unfinished.count} runs that did not finish`} spent ${costWithTokens(formatCost(unfinished.costUsd), unfinished.tokens)}.`,
	].filter((note) => note !== null);
}

export function CostLine({ row }: { row: FlowHealthRow }) {
	const { cost } = row;
	if (cost === null) return <NoLine />;
	return (
		<span className={LINE}>
			<SpreadStrip spread={cost} steadiness={row.steady.cost} />
			<span className="text-right text-xs whitespace-nowrap text-muted-foreground tabular-nums">
				{formatCost(cost.median)}
			</span>
		</span>
	);
}

export function TimeLine({ row }: { row: FlowHealthRow }) {
	const length = row.watch.length;
	if (!length) return <NoLine />;
	return (
		<span className={LINE}>
			<SpreadStrip spread={length} steadiness={row.steady.time} />
			<span className="text-right text-xs whitespace-nowrap text-muted-foreground tabular-nums">
				{formatDuration(length.median)}
			</span>
		</span>
	);
}
