import {
	type SpendDays,
	type SpendSaving,
	savingTitle,
	savingWhy,
} from "@nightshift/client";
import { Badge } from "@nightshift/ui/components/badge";
import { Button } from "@nightshift/ui/components/button";
import {
	Item,
	ItemContent,
	ItemDescription,
	ItemFooter,
	ItemGroup,
	ItemMedia,
	ItemTitle,
} from "@nightshift/ui/components/item";
import { Link } from "@tanstack/react-router";
import { chatAboutSaving } from "@/features/flows";
import { AgentButton } from "@/shared/agent-button";
import { formatCost, formatSpan } from "@/shared/format";
import { PageSection } from "@/shared/page";
import { CleanerWait, whWords } from "./spend-energy";

const SHOWN = 3;

export function WaysToSave({
	days,
	projectName,
}: {
	days: SpendDays;
	projectName: (projectId: string) => string | undefined;
}) {
	const shown = days.savings.slice(0, SHOWN);
	const rest = days.savings.slice(SHOWN);
	const share = days.total > 0 ? (days.saves / days.total) * 100 : 0;
	const restWh = rest.reduce<number | null>(
		(sum, saving) =>
			saving.energyWh === null ? sum : (sum ?? 0) + saving.energyWh,
		null,
	);
	const restMs = rest.reduce((sum, saving) => sum + saving.ms, 0);
	return (
		<PageSection
			title="Ways to save"
			description={`What each change could have saved in the last ${days.range} days. Money, energy and run time move together, so one list holds all three.`}
		>
			{shown.length === 0 ? (
				<p className="rounded-md border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
					No way to save in the last {days.range} days. Each run finished, did
					work, and cost near a usual run.
				</p>
			) : (
				<>
					<Item className="border-status-finished/30 bg-status-finished/10">
						<ItemContent>
							<span className="flex flex-wrap items-baseline gap-x-3 gap-y-1 tabular-nums">
								<span className="text-2xl font-semibold tracking-tight text-status-finished">
									{formatCost(days.saves)}
								</span>
								<span className="text-sm text-status-finished">
									of {formatCost(days.total)} · {Math.round(share)}%
								</span>
								<span className="text-sm font-medium text-status-waiting">
									{[
										days.savesWh !== null && days.savesWh > 0
											? whWords(days.savesWh, false)
											: null,
										days.savesMs > 0
											? `${formatSpan(days.savesMs)} less run time`
											: null,
									]
										.filter((part) => part !== null)
										.join(" · ")}
								</span>
							</span>
						</ItemContent>
					</Item>
					<ItemGroup className="gap-3">
						{shown.map((saving, index) => (
							<SavingItem
								key={saving.key}
								saving={saving}
								rank={index + 1}
								project={projectName(saving.projectId)}
							/>
						))}
					</ItemGroup>
					{rest.length > 0 ? (
						<p className="px-1 text-sm text-muted-foreground tabular-nums">
							{rest.length} smaller{" "}
							{rest.length === 1 ? "way saves" : "ways save"}{" "}
							{[
								formatCost(rest.reduce((sum, saving) => sum + saving.saves, 0)),
								restWh !== null && restWh > 0 ? whWords(restWh, false) : null,
								restMs > 0 ? formatSpan(restMs) : null,
							]
								.filter((part) => part !== null)
								.join(", ")
								.replace(/, ([^,]*)$/, " and $1")}{" "}
							together.
						</p>
					) : null}
				</>
			)}
			<CleanerWait days={days} projectName={projectName} />
		</PageSection>
	);
}

function SavingItem({
	saving,
	rank,
	project,
}: {
	saving: SpendSaving;
	rank: number;
	project: string | undefined;
}) {
	return (
		<Item variant="outline" role="listitem">
			<ItemMedia>
				<Badge
					variant="secondary"
					className="size-5.5 rounded-full px-0 tabular-nums"
				>
					{rank}
				</Badge>
			</ItemMedia>
			<ItemContent>
				<ItemTitle className="line-clamp-none">{savingTitle(saving)}</ItemTitle>
				<ItemDescription className="text-xs">
					<span className="font-mono">{saving.flow}</span>
					{project ? ` · ${project}` : null}
				</ItemDescription>
				<ItemDescription className="line-clamp-none pt-1 text-foreground/80">
					{savingWhy(saving, formatCost, formatSpan)}
				</ItemDescription>
			</ItemContent>
			<ItemContent className="items-end gap-0 self-start tabular-nums">
				<span className="text-base font-semibold">
					{formatCost(saving.saves)}
				</span>
				{saving.energyWh !== null && saving.energyWh > 0 ? (
					<span className="text-sm whitespace-nowrap text-status-waiting">
						{whWords(saving.energyWh, false)}
					</span>
				) : null}
				{saving.ms > 0 ? (
					<span className="text-sm whitespace-nowrap text-muted-foreground">
						{formatSpan(saving.ms)}
					</span>
				) : null}
			</ItemContent>
			<ItemFooter className="justify-end">
				<SavingActions saving={saving} linked={project !== undefined} />
			</ItemFooter>
		</Item>
	);
}

function SavingActions({
	saving,
	linked,
}: {
	saving: SpendSaving;
	linked: boolean;
}) {
	return (
		<span className="flex flex-wrap justify-end gap-2">
			<Button
				size="xs"
				variant="ghost"
				nativeButton={false}
				render={<Link to="/runs/$runId" params={{ runId: saving.runId }} />}
			>
				Open the run
			</Button>
			{linked ? (
				<>
					<Button
						size="xs"
						variant="outline"
						nativeButton={false}
						render={
							<Link
								to="/projects/$projectId/flows/$name"
								params={{ projectId: saving.projectId, name: saving.flow }}
							/>
						}
					>
						Open the flow
					</Button>
					<AgentButton
						entry="spend.saving"
						size="xs"
						variant="outline"
						title="Opens the flow with a chat. The Improver reads the run and proposes a change."
						link={
							<Link
								to="/projects/$projectId/flows/$name"
								params={{ projectId: saving.projectId, name: saving.flow }}
								search={{ chat: chatAboutSaving(saving) }}
							/>
						}
					/>
				</>
			) : null}
		</span>
	);
}
