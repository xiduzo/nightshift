import { isLaunchNotice, subagentTask } from "@nightshift/client";
import { Badge } from "@nightshift/ui/components/badge";
import {
	Trace,
	TraceCollapsible,
	TraceCollapsibleContent,
	TraceCollapsibleTrigger,
	TraceDescription,
	TraceIcon,
	TraceLine,
	TraceTitle,
} from "@nightshift/ui/components/trace";
import { BotIcon } from "lucide-react";
import { memo, useState } from "react";
import { formatDuration } from "@/shared/format";
import { Markdown } from "@/shared/markdown";
import type { MessageItem, ToolItem } from "../transcript-items";
import { Reasoning } from "./reasoning";
import { ToolCallRow } from "./tool-call-row";

export function isSubagentCall(item: ToolItem): boolean {
	return item.hasInput && subagentTask(item.name, item.input) !== null;
}

function subagentState(item: ToolItem, running: boolean) {
	const steps = item.steps ?? [];
	const last = steps.at(-1);
	const background = item.result !== undefined && isLaunchNotice(item.result);
	const answer: MessageItem | undefined =
		item.result !== undefined && last?.kind === "message" ? last : undefined;
	const working =
		running &&
		(item.result === undefined || (background && answer === undefined));
	const result = answer?.text ?? (background ? undefined : item.result);
	return {
		working,
		result,
		steps: answer ? steps.slice(0, -1) : steps,
	};
}

export const SubagentRun = memo(function SubagentRun({
	item,
	running,
	projectRoot,
}: {
	item: ToolItem;
	running: boolean;
	projectRoot?: string | undefined;
}) {
	const [open, setOpen] = useState<boolean>();
	const task = subagentTask(item.name, item.input);
	const { working, result, steps } = subagentState(item, running);
	const failed = !working && item.failed === true;
	const agent = task?.agent ? `the ${task.agent} agent` : "an agent";
	const title = working
		? `Running ${agent}`
		: failed
			? `Could not run ${agent}`
			: `Ran ${agent}`;
	const end = Math.max(item.endedAt ?? 0, item.lastAt ?? 0);
	const took = !working && end > item.at ? formatDuration(end - item.at) : null;

	return (
		<Trace>
			<TraceCollapsible open={open ?? working} onOpenChange={setOpen}>
				<TraceCollapsibleTrigger>
					<TraceLine
						status={working ? "running" : failed ? "error" : undefined}
						className="text-xs"
					>
						<TraceIcon>
							<BotIcon className="size-3.5" />
						</TraceIcon>
						<TraceTitle>{title}</TraceTitle>
						{task?.description ? (
							<TraceDescription className="min-w-0 shrink truncate">
								{task.description}
							</TraceDescription>
						) : null}
						{took ? <TraceDescription>· {took}</TraceDescription> : null}
					</TraceLine>
				</TraceCollapsibleTrigger>
				<TraceCollapsibleContent
					keepMounted
					className="flex flex-col gap-3 text-xs"
				>
					{task?.prompt ? (
						<Markdown text={task.prompt} className="max-w-none text-xs" />
					) : null}
					{task?.model ? (
						<div className="flex flex-wrap gap-1">
							<Badge variant="secondary">{task.model}</Badge>
						</div>
					) : null}
					{steps.length > 0 ? (
						<div className="flex flex-col gap-2">
							{steps.map((step) =>
								step.kind === "tool" ? (
									<ToolCallRow
										key={step.key}
										item={step}
										running={working}
										projectRoot={projectRoot}
									/>
								) : step.kind === "thinking" ? (
									<Reasoning key={step.key} item={step} running={working} />
								) : (
									<Markdown
										key={step.key}
										text={step.text}
										className="max-w-none text-xs"
									/>
								),
							)}
						</div>
					) : null}
					{result !== undefined && result.trim() !== "" ? (
						<section className="flex flex-col gap-1.5">
							<h4 className="font-medium">Answer</h4>
							<Markdown text={result} className="max-w-none text-xs" />
						</section>
					) : working ? null : (
						<p>No answer.</p>
					)}
				</TraceCollapsibleContent>
			</TraceCollapsible>
		</Trace>
	);
});
