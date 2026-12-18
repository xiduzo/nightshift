import { moveStep, moveText } from "@nightshift/client";
import { Button } from "@nightshift/ui/components/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@nightshift/ui/components/collapsible";
import {
	Item,
	ItemContent,
	ItemDescription,
	ItemFooter,
	ItemMedia,
	ItemTitle,
} from "@nightshift/ui/components/item";
import { Spinner } from "@nightshift/ui/components/spinner";
import { Link } from "@tanstack/react-router";
import { ChevronRightIcon, LightbulbIcon } from "lucide-react";
import { AgentButton } from "@/shared/agent-button";
import { formatCost, formatDuration } from "@/shared/format";
import { chatAboutMove } from "../chat";
import type { Handle } from "./handles";

export type HandleAction = (handle: Handle) => void;

export type HandleContext = {
	projectId: string;
	flowName: string;
	mayChange: boolean;
	busy: boolean;
	onHandle: HandleAction;
};

const FORMAT = { cost: formatCost, time: formatDuration };

export function HandleList({
	handles,
	context,
}: {
	handles: readonly Handle[];
	context: HandleContext;
}) {
	const [first, ...more] = handles;
	if (!first) return null;
	return (
		<div className="flex flex-col gap-2">
			<HandleItem handle={first} context={context} />
			{more.length > 0 ? (
				<Collapsible className="flex flex-col gap-2">
					<CollapsibleTrigger
						render={
							<Button
								variant="ghost"
								size="xs"
								className="group/more self-start text-muted-foreground"
							/>
						}
					>
						<ChevronRightIcon
							data-icon="inline-start"
							className="transition-transform group-data-[panel-open]/more:rotate-90"
						/>
						{more.length === 1
							? "1 more change to try"
							: `${more.length} more changes to try`}
					</CollapsibleTrigger>
					<CollapsibleContent className="flex flex-col gap-2">
						{more.map((handle) => (
							<HandleItem key={handle.key} handle={handle} context={context} />
						))}
					</CollapsibleContent>
				</Collapsible>
			) : null}
		</div>
	);
}

function HandleItem({
	handle,
	context,
}: {
	handle: Handle;
	context: HandleContext;
}) {
	const { title, text } =
		handle.kind === "move"
			? (({ title, why }) => ({ title, text: why }))(
					moveText(handle.move, FORMAT),
				)
			: handle;
	return (
		<Item variant="outline" size="sm" className="items-start">
			<ItemMedia variant="icon">
				<LightbulbIcon />
			</ItemMedia>
			<ItemContent className="min-w-0">
				<ItemTitle>{title}</ItemTitle>
				<ItemDescription className="line-clamp-none text-xs">
					{text}
				</ItemDescription>
			</ItemContent>
			<ItemFooter className="justify-start pl-9">
				<HandleActions handle={handle} context={context} />
			</ItemFooter>
		</Item>
	);
}

function HandleActions({
	handle,
	context,
}: {
	handle: Handle;
	context: HandleContext;
}) {
	if (handle.kind === "move") {
		const step = moveStep(handle.move);
		return (
			<>
				<AgentButton
					entry="flow.move"
					size="xs"
					variant="default"
					link={
						<Link
							to="/projects/$projectId/flows/$name"
							params={{ projectId: context.projectId, name: context.flowName }}
							search={{
								chat: chatAboutMove({
									kind: handle.move.kind,
									runId: handle.move.runId,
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
						<Link to="/runs/$runId" params={{ runId: handle.move.runId }} />
					}
				>
					Open the run
				</Button>
			</>
		);
	}
	return (
		<Button
			size="xs"
			disabled={!context.mayChange || context.busy}
			onClick={() => context.onHandle(handle)}
		>
			{context.busy ? <Spinner data-icon="inline-start" /> : null}
			{handle.action}
		</Button>
	);
}
