import { daysOf } from "@nightshift/client";
import { Button } from "@nightshift/ui/components/button";
import { Card } from "@nightshift/ui/components/card";
import { Skeleton } from "@nightshift/ui/components/skeleton";
import { useQuery } from "@tanstack/react-query";
import { ZapIcon } from "lucide-react";
import { useState } from "react";
import {
	CopyProjectHere,
	ProjectFolderLine,
	ProjectMenu,
	ProjectPage,
} from "@/features/projects";
import { QuickRunDialog } from "@/features/runs";
import type { DayRange, DayRangeSummary } from "@/shared/api";
import { PageHeading } from "@/shared/page";
import { CleanerHeadline } from "./energy-cells";
import { Against, FlowRows } from "./flow-rows";
import { dashboardQueries } from "./queries";
import { RangeBar } from "./range-bar";

export function ProjectDashboardPage({
	projectId,
	range,
	onRangeChange,
}: {
	projectId: string;
	range: DayRange;
	onRangeChange: (range: DayRange) => void;
}) {
	const summary = useQuery(dashboardQueries.summary({ projectId }));
	const [quickRun, setQuickRun] = useState(false);
	const days = summary.data ? daysOf(summary.data, range) : undefined;

	return (
		<ProjectPage
			projectId={projectId}
			actions={() => <RangeBar value={range} onValueChange={onRangeChange} />}
		>
			{(project) => (
				<>
					<PageHeading
						title={project.name}
						description={<ProjectFolderLine project={project} />}
						actions={
							<>
								<Button
									variant="outline"
									size="sm"
									onClick={() => setQuickRun(true)}
								>
									<ZapIcon data-icon="inline-start" />
									Quick run
								</Button>
								<ProjectMenu project={project} variant="outline" />
							</>
						}
					/>

					<CopyProjectHere project={project} />

					<div className="flex flex-wrap items-baseline gap-x-8 gap-y-2">
						<NeededYou days={days} range={range} />
						{days ? <CleanerHeadline days={days} /> : null}
					</div>
					<Card className="gap-0 py-0">
						<FlowRows
							project={project}
							rows={days?.flows?.rows}
							range={range}
						/>
					</Card>

					<QuickRunDialog
						projectId={project.id}
						open={quickRun}
						onOpenChange={setQuickRun}
					/>
				</>
			)}
		</ProjectPage>
	);
}

function NeededYou({
	days,
	range,
}: {
	days: DayRangeSummary | undefined;
	range: DayRange;
}) {
	if (!days) return <Skeleton className="h-7 w-80" />;
	const watches = (days.flows?.rows ?? []).map((row) => row.watch.attention);
	if (watches.length === 0) return null;
	const now = watches.reduce((sum, a) => sum + a.unplanned, 0);
	const before = watches.reduce((sum, a) => sum + a.before.unplanned, 0);
	return (
		<p className="flex flex-wrap items-baseline gap-x-2 text-sm">
			<span className="text-xl font-semibold tabular-nums">{now}</span>
			<span className="text-muted-foreground">
				{now === 1 ? "time" : "times"} a flow needed you without a plan in the
				last {range} days
			</span>
			<Against now={now} before={before} />
		</p>
	);
}
