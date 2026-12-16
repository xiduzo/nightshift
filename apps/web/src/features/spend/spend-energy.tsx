import {
	cleanerPercent,
	cleanerShareWords,
	formatWh,
	measuredWords,
	type SpendDays,
} from "@nightshift/client";
import { Button } from "@nightshift/ui/components/button";
import {
	Item,
	ItemActions,
	ItemContent,
	ItemDescription,
	ItemMedia,
	ItemTitle,
} from "@nightshift/ui/components/item";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nightshift/ui/components/tooltip";
import { cn } from "@nightshift/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import { InfoIcon, LeafIcon } from "lucide-react";
import { EstimateNote, GridSource } from "@/shared/energy";

type CleanerCount = NonNullable<SpendDays["energy"]["cleaner"]>;

const CLEANER_GOOD = 50;

export function whWords(wh: number, measured: boolean): string {
	return measured ? formatWh(wh) : `≈ ${formatWh(wh)}`;
}

export function EnergyCell({
	wh,
	measuredWh,
	cleaner,
	strong = false,
}: {
	wh: number | null;
	measuredWh: number;
	cleaner: CleanerCount | null;
	strong?: boolean;
}) {
	if (wh === null) {
		return <span className="text-muted-foreground">—</span>;
	}
	const measured = measuredWh >= wh;
	const share = cleaner ? cleanerPercent(cleaner) : null;
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<span className="flex flex-col items-end gap-0.5 tabular-nums" />
				}
			>
				<span
					className={cn(
						strong ? "font-semibold" : "font-medium",
						!measured && "text-status-waiting",
					)}
				>
					{whWords(wh, measured)}
				</span>
				<span
					className={cn(
						"text-xs whitespace-nowrap",
						share !== null && share >= CLEANER_GOOD
							? "text-status-finished"
							: "text-muted-foreground",
					)}
				>
					{measured
						? "measured"
						: cleaner
							? cleanerShareWords(cleaner)
							: "not known"}
				</span>
			</TooltipTrigger>
			<TooltipContent className="flex max-w-xs flex-col items-start gap-0.5 tabular-nums">
				{measuredWords(wh, measuredWh) ?? <EstimateNote />}
				{cleaner ? (
					<span>
						{cleaner.in} of {cleaner.of} runs started in a cleaner hour.
					</span>
				) : (
					<span>Night Shift does not know where these runs started.</span>
				)}
				{cleaner ? <GridSource /> : null}
			</TooltipContent>
		</Tooltip>
	);
}

export function EstimateLine() {
	return (
		<p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
			<InfoIcon className="size-4 text-status-waiting" aria-hidden="true" />≈
			marks an estimate. Energy of cloud models comes from public averages, not
			from a meter. Compare flows with it, do not count on it.
			<Link
				to="/settings"
				search={{ section: "energy" }}
				className="font-medium text-foreground hover:underline"
			>
				Change the averages
			</Link>
		</p>
	);
}

export function CleanerWait({
	days,
	projectName,
}: {
	days: SpendDays;
	projectName: (projectId: string) => string | undefined;
}) {
	const wait = days.energy.waits[0];
	if (!wait) return null;
	const project = projectName(wait.projectId);
	const share = Math.round(((wait.of - wait.outside) / wait.of) * 100);
	return (
		<Item className="border-status-finished/30 bg-status-finished/10">
			<ItemMedia variant="icon" className="text-status-finished">
				<LeafIcon />
			</ItemMedia>
			<ItemContent>
				<ItemTitle className="line-clamp-none">
					Also: let its runs wait for a cleaner hour
				</ItemTitle>
				<ItemDescription className="text-xs">
					<span className="font-mono">{wait.flow}</span>
					{project ? ` · ${project}` : null}
				</ItemDescription>
				<ItemDescription className="line-clamp-none pt-1 text-foreground/80">
					It saves no money, energy or time. {wait.outside} of {wait.of}{" "}
					{wait.of === 1 ? "run" : "runs"} started outside a cleaner hour. A
					wait moves them to hours with more sun and wind.
				</ItemDescription>
			</ItemContent>
			<ItemContent className="items-end gap-0 self-start tabular-nums">
				<span className="text-muted-foreground">$0</span>
				<span className="text-xs whitespace-nowrap text-status-finished">
					now {share}% in cleaner hours
				</span>
			</ItemContent>
			{project ? (
				<ItemActions className="basis-full justify-end">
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
}
