import {
	Trace,
	TraceCollapsible,
	TraceCollapsibleContent,
	TraceCollapsibleTrigger,
	TraceIcon,
	TraceLine,
	TraceTitle,
} from "@nightshift/ui/components/trace";
import { BrainIcon } from "lucide-react";
import { memo, useState } from "react";
import { Markdown } from "@/shared/markdown";
import type { ThinkingItem } from "../transcript-items";
import { thoughtTitle } from "./thought-title";

const ReasoningLine = memo(function ReasoningLine({
	item,
	running,
}: {
	item: ThinkingItem;
	running: boolean;
}) {
	const [open, setOpen] = useState<boolean>();
	const thinking = running && !item.done;
	return (
		<TraceCollapsible open={open ?? thinking} onOpenChange={setOpen}>
			<TraceCollapsibleTrigger>
				<TraceLine
					status={thinking ? "running" : undefined}
					className="text-xs"
				>
					<TraceIcon>
						<BrainIcon className="size-3.5" />
					</TraceIcon>
					<TraceTitle>{thinking ? "Thinking…" : thoughtTitle(item)}</TraceTitle>
				</TraceLine>
			</TraceCollapsibleTrigger>
			<TraceCollapsibleContent keepMounted className="text-xs">
				<Markdown text={item.text} className="max-w-none text-xs" />
			</TraceCollapsibleContent>
		</TraceCollapsible>
	);
});

export function Reasoning({
	item,
	running,
}: {
	item: ThinkingItem;
	running: boolean;
}) {
	return (
		<Trace>
			<ReasoningLine item={item} running={running} />
		</Trace>
	);
}
