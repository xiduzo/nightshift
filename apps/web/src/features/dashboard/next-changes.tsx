import {
	type FlowMove,
	type MoveTone,
	moveStep,
	moveText,
	moveTone,
	moveToneLabel,
} from "@nightshift/client";
import { Button } from "@nightshift/ui/components/button";
import {
	Item,
	ItemActions,
	ItemContent,
	ItemDescription,
	ItemGroup,
	ItemMedia,
	ItemTitle,
} from "@nightshift/ui/components/item";
import { cn } from "@nightshift/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import { ArrowUpRightIcon, HandIcon, WrenchIcon } from "lucide-react";
import { useState } from "react";
import { chatAboutMove } from "@/features/flows";
import type { ProjectDetails } from "@/features/projects";
import { AgentButton } from "@/shared/agent-button";
import { formatCost, formatDuration } from "@/shared/format";

const MAX_MOVES = 4;

const TONE: Record<MoveTone, { icon: typeof HandIcon; className: string }> = {
	up: { icon: ArrowUpRightIcon, className: "text-status-finished" },
	fix: { icon: WrenchIcon, className: "text-status-failed" },
	hold: { icon: HandIcon, className: "text-status-waiting" },
};

const FORMAT = { cost: formatCost, time: formatDuration };

export function NextChanges({
	project,
	flow,
	moves,
}: {
	project: ProjectDetails;
	flow: string;
	moves: FlowMove[];
}) {
	const [open, setOpen] = useState(false);
	if (moves.length === 0) {
		return (
			<p className="text-muted-foreground">Its runs show nothing to change.</p>
		);
	}
	return (
		<ItemGroup className="gap-2">
			{moves.slice(0, open ? MAX_MOVES : 1).map((move, index) => {
				const tone = moveTone(move);
				const { icon: Icon, className } = TONE[tone];
				const { title, why } = moveText(move, FORMAT);
				const step = moveStep(move);
				return (
					<Item key={`${move.kind}-${step ?? ""}`} size="sm" variant="outline">
						<ItemMedia variant="icon">
							<Icon
								className={cn("size-4", className)}
								aria-label={moveToneLabel(tone)}
							/>
						</ItemMedia>
						<ItemContent className="min-w-0">
							<ItemTitle>{title}</ItemTitle>
							<ItemDescription className="text-xs">{why}</ItemDescription>
						</ItemContent>
						<ItemActions>
							<AgentButton
								entry="flow.move"
								size="xs"
								variant={index === 0 ? "default" : "outline"}
								link={
									<Link
										to="/projects/$projectId/flows/$name"
										params={{ projectId: project.id, name: flow }}
										search={{
											chat: chatAboutMove({
												kind: move.kind,
												runId: move.runId,
												...(step ? { step } : {}),
											}),
										}}
									/>
								}
							/>
							<Button
								size="xs"
								variant="ghost"
								nativeButton={false}
								render={
									<Link to="/runs/$runId" params={{ runId: move.runId }} />
								}
							>
								Open the run
							</Button>
						</ItemActions>
					</Item>
				);
			})}
			{moves.length > 1 ? (
				<Button
					size="xs"
					variant="ghost"
					className="self-start"
					onClick={() => setOpen(!open)}
				>
					{open
						? "Show only the first"
						: `Show ${Math.min(moves.length, MAX_MOVES) - 1} more`}
				</Button>
			) : null}
		</ItemGroup>
	);
}
