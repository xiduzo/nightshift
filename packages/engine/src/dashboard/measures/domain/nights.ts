import { isTestRun } from "../../../run-status";
import { lastDays } from "./clock";
import type { NightRange, TopRows } from "./measure-types";
import type { RunIn } from "./runs";
import { toLatestReport, topRows } from "./stats";
import type { FlowReport } from "./summary-types";

export type PlacedRun<Run extends RunIn = RunIn> = {
	run: Run;
	day: number;
	group: string;
};

export function notTests<Run extends RunIn>(
	runs: readonly PlacedRun<Run>[],
): PlacedRun<Run>[] {
	return runs.filter(({ run }) => !isTestRun(run));
}

export function reportsOf(
	range: NightRange,
	runs: readonly PlacedRun[],
	now: number,
	timeZone: string,
): TopRows<FlowReport> {
	const first = lastDays(range, now, timeZone)[0] ?? 0;
	const inRange = notTests(runs).filter(({ day }) => day >= first);
	const flows = new Map<string, FlowReport>();
	for (const { run, group } of inRange) {
		const report = toLatestReport(run);
		if (report === null) continue;
		const key = `${run.projectId}/${run.flowName ?? run.title}`;
		const newest = flows.get(key);
		if (newest && newest.endedAt >= report.endedAt) continue;
		flows.set(key, {
			...report,
			key,
			group,
			title: run.flowName ?? run.title,
		});
	}
	return topRows([...flows.values()].sort((a, b) => b.endedAt - a.endedAt));
}
