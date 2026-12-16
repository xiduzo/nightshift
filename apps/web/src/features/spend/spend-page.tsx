import {
	Alert,
	AlertDescription,
	AlertTitle,
} from "@nightshift/ui/components/alert";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@nightshift/ui/components/empty";
import { Skeleton } from "@nightshift/ui/components/skeleton";
import { useQuery } from "@tanstack/react-query";
import { CircleAlertIcon, CircleHelpIcon, CoinsIcon } from "lucide-react";
import { RangeBar } from "@/features/dashboard";
import { projectQueries } from "@/features/projects";
import type { DayRange } from "@/shared/api";
import { PageHeading, PageSection, SiteHeader } from "@/shared/page";
import { HelpCost } from "./help-cost";
import { spendQuery } from "./queries";
import { EstimateLine } from "./spend-energy";
import { SpendFlows } from "./spend-flows";
import { SpendTiles } from "./spend-tiles";
import { WaysToSave } from "./ways-to-save";

export function SpendPage({
	range,
	onRangeChange,
}: {
	range: DayRange;
	onRangeChange: (range: DayRange) => void;
}) {
	const spend = useQuery(spendQuery());
	const projects = useQuery(projectQueries.list());
	const days = spend.data?.ranges.find((r) => r.range === range);
	const projectName = (projectId: string) =>
		projects.data?.find((project) => project.id === projectId)?.name;

	return (
		<>
			<SiteHeader crumbs={[{ label: "Spend" }]} />
			<div className="flex flex-1 flex-col gap-6 p-4 md:p-6">
				<PageHeading
					title="Spend"
					description="What your flows cost and use, how steady that is, and where a change saves."
					actions={<RangeBar value={range} onValueChange={onRangeChange} />}
				/>

				{spend.error && !days ? (
					<Alert variant="destructive">
						<CircleAlertIcon />
						<AlertTitle>Night Shift could not load the spend</AlertTitle>
						<AlertDescription>
							Open this page again in a moment.
						</AlertDescription>
					</Alert>
				) : !days ? (
					<>
						<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-[1.9fr_1fr_1fr]">
							<Skeleton className="h-36 w-full rounded-xl" />
							<Skeleton className="h-36 w-full rounded-xl" />
							<Skeleton className="h-36 w-full rounded-xl" />
						</div>
						<Skeleton className="h-64 w-full rounded-xl" />
					</>
				) : days.runs === 0 && days.help.answers === 0 ? (
					<Empty className="border border-dashed">
						<EmptyHeader>
							<EmptyMedia variant="icon">
								<CoinsIcon />
							</EmptyMedia>
							<EmptyTitle>No run in the last {range} days</EmptyTitle>
							<EmptyDescription>
								Start a flow, or give one a schedule. This page shows what its
								runs cost.
							</EmptyDescription>
						</EmptyHeader>
					</Empty>
				) : (
					<>
						{days.unknown > 0 ? (
							<Alert>
								<CircleHelpIcon />
								<AlertTitle>Some costs are not known</AlertTitle>
								<AlertDescription>
									{days.unknown === 1
										? `1 run in the last ${range} days has a step that did not report its cost.`
										: `${days.unknown} runs in the last ${range} days have a step that did not report its cost.`}{" "}
									The totals do not include those steps.
								</AlertDescription>
							</Alert>
						) : null}
						<SpendTiles days={days} />
						<EstimateLine />
						<div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1.8fr)_minmax(24rem,1fr)]">
							<PageSection
								title="How predictable each flow is"
								description="One score per flow from its run time, tokens and energy. Hover a score to see why."
							>
								<SpendFlows days={days} projectName={projectName} />
							</PageSection>
							<div className="flex min-w-0 flex-col gap-8">
								<WaysToSave days={days} projectName={projectName} />
								<HelpCost days={days} />
							</div>
						</div>
					</>
				)}
			</div>
		</>
	);
}
