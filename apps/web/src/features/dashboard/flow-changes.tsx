import { changeSummary } from "@nightshift/client";
import {
	Alert,
	AlertDescription,
	AlertTitle,
} from "@nightshift/ui/components/alert";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@nightshift/ui/components/card";
import { Skeleton } from "@nightshift/ui/components/skeleton";
import { useQuery } from "@tanstack/react-query";
import { CircleAlertIcon, HourglassIcon } from "lucide-react";
import { useState } from "react";
import type { ProjectDetails } from "@/features/projects";
import type { DayRange, FlowHealthRow } from "@/shared/api";
import { formatRelative, useNow } from "@/shared/format";
import { BeforeAfter, lensesOf } from "./before-after";
import { ChangeTimeline } from "./change-timeline";
import { NextChanges } from "./next-changes";
import { dashboardQueries } from "./queries";

export function FlowChanges({
	project,
	row,
	range,
}: {
	project: ProjectDetails;
	row: FlowHealthRow;
	range: DayRange;
}) {
	const now = useNow(60_000);
	const [lensKey, setLensKey] = useState<string | null>(null);
	const changes = useQuery(
		dashboardQueries.changes(project.id, row.name, range),
	);

	if (changes.isPending) {
		return (
			<div className="flex flex-col gap-3 bg-muted/30 px-4 py-4 pl-13">
				<Skeleton className="h-12 w-full" />
				<Skeleton className="h-48 w-full" />
			</div>
		);
	}
	if (changes.isError) {
		return (
			<div className="bg-muted/30 px-4 py-4 pl-13">
				<Alert>
					<CircleAlertIcon />
					<AlertTitle>
						Night Shift could not compare the runs of this flow
					</AlertTitle>
					<AlertDescription>Open the row again in a moment.</AlertDescription>
				</Alert>
			</div>
		);
	}

	const data = changes.data;
	const { pending } = data;
	const lenses = lensesOf(data, now);
	const lens = lenses.find((one) => one.key === lensKey) ?? lenses[0];
	return (
		<div className="flex flex-col gap-4 bg-muted/30 px-4 py-4 pl-13">
			<ChangeTimeline
				changes={data}
				now={now}
				lens={lens}
				onLens={setLensKey}
			/>
			<div className="grid items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
				<Card size="sm">
					<CardHeader>
						<CardTitle>Before and after</CardTitle>
						<CardDescription>
							Pick a moment here, or a mark on the timeline.
						</CardDescription>
					</CardHeader>
					<CardContent className="flex flex-col gap-3">
						{pending ? (
							<Alert>
								<HourglassIcon />
								<AlertTitle>
									You changed the flow {formatRelative(pending.at, now)}
								</AlertTitle>
								<AlertDescription>
									{changeSummary(pending)}. No run since. The next runs show its
									effect. Until then, the table shows your change before it.
								</AlertDescription>
							</Alert>
						) : null}
						<BeforeAfter lenses={lenses} lens={lens} onLens={setLensKey} />
					</CardContent>
				</Card>
				<Card size="sm">
					<CardHeader>
						<CardTitle>The next change to try</CardTitle>
						<CardDescription>
							Make one change at a time. From the last {data.read}{" "}
							{data.read === 1 ? "run" : "runs"}.
						</CardDescription>
					</CardHeader>
					<CardContent>
						<NextChanges project={project} flow={row.name} moves={data.moves} />
					</CardContent>
				</Card>
			</div>
		</div>
	);
}
