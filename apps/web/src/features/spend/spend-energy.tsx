import type { SpendDays, SpendFlow, SpendSaving } from "@nightshift/client";
import { Button } from "@nightshift/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@nightshift/ui/components/card";
import {
	Item,
	ItemActions,
	ItemContent,
	ItemDescription,
	ItemGroup,
	ItemTitle,
} from "@nightshift/ui/components/item";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nightshift/ui/components/tooltip";
import { cn } from "@nightshift/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import { LeafIcon } from "lucide-react";
import {
	cleanerPercent,
	EstimateNote,
	formatWh,
	GridSource,
	measuredWords,
	shareOf,
} from "@/shared/energy";
import { PageSection } from "@/shared/page";

type Usual = NonNullable<SpendDays["energy"]["usual"]>;

function periodsWord(range: SpendDays["range"], periods: number): string {
	if (range === 7) return `${periods} weeks`;
	if (range === 30) return `${periods} months`;
	return `${periods} periods of ${range} days`;
}

function placeWords(usual: Usual): string {
	return `${usual.place} your usual range`;
}

export function EnergyTile({ days }: { days: SpendDays }) {
	const { energy } = days;
	const { wh, usual, cleaner } = energy;
	const second = [
		wh === null ? null : `≈ ${formatWh(wh)}`,
		cleaner ? `${cleanerPercent(cleaner)}% in cleaner hours` : null,
	].filter((part) => part !== null);
	return (
		<Card size="sm">
			<Tooltip>
				<TooltipTrigger render={<CardHeader className="cursor-default" />}>
					<CardDescription>Energy</CardDescription>
					<CardTitle
						className={cn(
							"text-lg font-semibold tracking-tight first-letter:uppercase",
							usual?.place === "above" && "text-status-waiting",
						)}
					>
						{usual
							? placeWords(usual)
							: wh === null
								? "—"
								: `≈ ${formatWh(wh)}`}
					</CardTitle>
				</TooltipTrigger>
				<TooltipContent className="flex max-w-xs flex-col items-start gap-0.5 tabular-nums">
					{wh === null ? (
						<span>No run in these days has a known energy.</span>
					) : (
						<span>
							≈ {formatWh(wh)} in the last {days.range} days, from{" "}
							{energy.known} of {days.runs} runs.
						</span>
					)}
					{wh === null ? null : (
						<span>{measuredWords(wh, energy.measuredWh)}</span>
					)}
					{usual ? (
						<span>
							Your usual range is ≈ {formatWh(usual.low)} to{" "}
							{formatWh(usual.high)}, from the{" "}
							{periodsWord(days.range, usual.periods)} before.
						</span>
					) : wh !== null ? (
						<span>A usual range needs runs in 2 earlier periods.</span>
					) : null}
					<EstimateNote />
					{cleaner ? <GridSource /> : null}
				</TooltipContent>
			</Tooltip>
			<CardContent className="text-xs text-muted-foreground tabular-nums">
				{second.length > 0
					? second.join(" · ")
					: "No run has a known energy yet."}
			</CardContent>
		</Card>
	);
}

export function FlowEnergy({
	flow,
	total,
}: {
	flow: SpendFlow;
	total: number | null;
}) {
	const share = flow.energyWh === null ? null : shareOf(flow.energyWh, total);
	if (flow.energyWh === null || share === null) {
		return <span className="text-right text-muted-foreground">—</span>;
	}
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<span className="flex flex-col items-end gap-0.5 tabular-nums" />
				}
			>
				<span className="font-medium">{share}% of all</span>
				<span className="text-xs whitespace-nowrap text-muted-foreground">
					≈ {formatWh(flow.energyWh)}
				</span>
			</TooltipTrigger>
			<TooltipContent className="flex max-w-xs flex-col items-start gap-0.5 tabular-nums">
				<span>
					{flow.flow} used {share}% of the energy of all flows, ≈{" "}
					{formatWh(flow.energyWh)}.
				</span>
				{flow.cleaner ? (
					<span className="inline-flex items-center gap-1">
						<LeafIcon className="size-3" aria-hidden="true" />
						{flow.cleaner.in} of {flow.cleaner.of} runs started in a cleaner
						hour.
					</span>
				) : null}
				<EstimateNote />
				{flow.cleaner ? <GridSource /> : null}
			</TooltipContent>
		</Tooltip>
	);
}

export function SavingEnergy({
	saving,
	total,
}: {
	saving: SpendSaving;
	total: number | null;
}) {
	const share =
		saving.energyWh === null ? null : shareOf(saving.energyWh, total);
	if (saving.energyWh === null || share === null || share === 0) return null;
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums" />
				}
			>
				{share}% of energy
			</TooltipTrigger>
			<TooltipContent className="flex max-w-xs flex-col items-start gap-0.5 tabular-nums">
				<span>This change could save ≈ {formatWh(saving.energyWh)}.</span>
				<EstimateNote />
			</TooltipContent>
		</Tooltip>
	);
}

const WAITS_SHOWN = 3;

export function WaitForCleanerHours({
	days,
	projectName,
}: {
	days: SpendDays;
	projectName: (projectId: string) => string | undefined;
}) {
	const waits = days.energy.waits.slice(0, WAITS_SHOWN);
	if (waits.length === 0) return null;
	return (
		<PageSection
			title="Wait for a cleaner hour"
			description="This saves no money. A schedule that waits starts its runs when the grid forecast has more sun and wind."
		>
			<ItemGroup className="gap-3">
				{waits.map((wait) => {
					const project = projectName(wait.projectId);
					const share =
						wait.energyWh === null
							? null
							: shareOf(wait.energyWh, days.energy.wh);
					return (
						<Item key={wait.key} variant="outline" role="listitem">
							<ItemContent>
								<ItemTitle className="inline-flex items-center gap-1.5">
									<LeafIcon
										className="size-3.5 text-muted-foreground"
										aria-hidden="true"
									/>
									<span className="font-mono">{wait.flow}</span>
								</ItemTitle>
								<ItemDescription className="line-clamp-none">
									{wait.outside} of {wait.of} scheduled{" "}
									{wait.of === 1 ? "run" : "runs"} started outside a cleaner
									hour
									{share !== null && share > 0
										? `, ${share}% of all energy`
										: ""}
									.
								</ItemDescription>
							</ItemContent>
							{project ? (
								<ItemActions>
									<Button
										size="xs"
										variant="outline"
										nativeButton={false}
										render={
											<Link
												to="/projects/$projectId/flows/$name"
												params={{ projectId: wait.projectId, name: wait.flow }}
											/>
										}
									>
										Open the flow
									</Button>
								</ItemActions>
							) : null}
						</Item>
					);
				})}
			</ItemGroup>
			<p className="px-1 text-xs">
				<GridSource />
			</p>
		</PageSection>
	);
}
