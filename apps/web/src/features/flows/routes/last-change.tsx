import {
	changeSummary,
	type FlowChanges,
	formatDay,
	verdictLabel,
} from "@nightshift/client";
import {
	Item,
	ItemActions,
	ItemContent,
	ItemDescription,
	ItemMedia,
	ItemTitle,
} from "@nightshift/ui/components/item";
import { cn } from "@nightshift/ui/lib/utils";
import {
	CircleCheckIcon,
	CircleMinusIcon,
	CircleXIcon,
	FlaskConicalIcon,
} from "lucide-react";
import { formatCost } from "@/shared/format";
import { Caption } from "./station-bars";

type Measured = NonNullable<FlowChanges["lastChange"]>;

const LOOK: Record<
	Measured["verdict"],
	{ icon: typeof CircleCheckIcon; className: string }
> = {
	better: { icon: CircleCheckIcon, className: "text-status-finished" },
	same: { icon: CircleMinusIcon, className: "text-muted-foreground" },
	worse: { icon: CircleXIcon, className: "text-status-failed" },
	few: { icon: FlaskConicalIcon, className: "text-status-waiting" },
};

export function LastChange({ changes }: { changes: FlowChanges }) {
	const { pending, lastChange } = changes;
	if (!pending && !lastChange) return null;
	return (
		<section className="flex flex-col gap-2">
			<Caption>Your last change</Caption>
			{pending ? (
				<Item variant="muted" size="sm">
					<ItemMedia variant="icon">
						<FlaskConicalIcon className="text-status-waiting" />
					</ItemMedia>
					<ItemContent>
						<ItemTitle>
							{changeSummary(pending)} on {formatDay(pending.at)}
						</ItemTitle>
						<ItemDescription className="text-xs">
							No run since. The next runs show if it helps.
						</ItemDescription>
					</ItemContent>
				</Item>
			) : lastChange ? (
				<Verdict change={lastChange} />
			) : null}
		</section>
	);
}

function Verdict({ change }: { change: Measured }) {
	const { icon: Icon, className } = LOOK[change.verdict];
	return (
		<Item variant="muted" size="sm">
			<ItemMedia variant="icon">
				<Icon className={className} />
			</ItemMedia>
			<ItemContent className="min-w-0">
				<ItemTitle>
					{changeSummary(change.change)} on {formatDay(change.change.at)}
				</ItemTitle>
				<ItemDescription className="line-clamp-none text-xs">
					{evidence(change)}
				</ItemDescription>
			</ItemContent>
			<ItemActions>
				<span className={cn("text-xs font-medium", className)}>
					{verdictLabel(change.verdict)}
				</span>
			</ItemActions>
		</Item>
	);
}

function evidence(change: Measured): string {
	const { before, after } = change;
	if (change.verdict === "few")
		return `${after.runs === 1 ? "1 run" : `${after.runs} runs`} since. Wait for more runs before you judge it.`;
	const parts = [
		`${after.finished} of ${after.runs} runs finished, against ${before.finished} of ${before.runs} before.`,
	];
	if (before.costUsd !== null && after.costUsd !== null)
		parts.push(
			`${formatCost(after.costUsd)} a run, was ${formatCost(before.costUsd)}.`,
		);
	return parts.join(" ");
}
