import type { FlowRoutes } from "@nightshift/client";
import type { Flow, FlowNode } from "@nightshift/flows";
import {
	Popover,
	PopoverContent,
	PopoverDescription,
	PopoverHeader,
	PopoverTitle,
	PopoverTrigger,
} from "@nightshift/ui/components/popover";
import { cn } from "@nightshift/ui/lib/utils";
import { ArrowRightIcon } from "lucide-react";
import { Fragment, useMemo } from "react";
import { type PartContext, type PartEdit, PartEditor } from "./parts";
import type { Origin, Part } from "./sentence-model";
import { sentenceOf } from "./sentence-of";
import { useProfileNames } from "./use-profile-names";

const ORIGIN: Record<Origin, string> = {
	you: "border-border bg-muted/40 text-foreground",
	learned: "border-outcome-sky/50 bg-outcome-sky/10 text-outcome-sky",
	default: "border-dashed border-muted-foreground/40 text-muted-foreground",
	look: "border-outcome-orange bg-outcome-orange text-background",
};

const ORIGIN_NOTE: Record<Origin, string> = {
	you: "You set this.",
	learned: "Night Shift read this from the flow and its runs.",
	default: "This is the default. You did not set it.",
	look: "This is worth a look. The runs say a change can help.",
};

const LEGEND: [Origin, string][] = [
	["you", "You set it"],
	["learned", "Learned from runs"],
	["default", "Default"],
	["look", "Worth a look"],
];

export function NodeSentence({
	projectId,
	node,
	flow,
	routes,
	looks,
	edit,
}: {
	projectId: string;
	node: FlowNode;
	flow: Flow;
	routes: FlowRoutes | undefined;
	looks: ReadonlySet<string>;
	edit: PartEdit | undefined;
}) {
	const profileName = useProfileNames(projectId);
	const facts = routes?.stations[node.id];
	const sentence = useMemo(
		() =>
			sentenceOf(node, {
				flow,
				facts,
				profileName,
				look: looks,
			}),
		[node, flow, facts, profileName, looks],
	);
	const ctx: PartContext = {
		projectId,
		flow,
		node,
		facts,
		runs: routes?.runs ?? 0,
		edit,
		profileName,
	};
	return (
		<div className="flex flex-col gap-6">
			<div className="flex flex-col gap-3 text-xl leading-relaxed">
				{sentence.map((line, index) => (
					<p
						key={index}
						className="flex flex-wrap items-baseline gap-x-2 gap-y-2"
					>
						{line.map((word, at) =>
							typeof word === "string" ? (
								<span
									key={at}
									className={cn(
										"text-muted-foreground",
										/^[.,:]/.test(word) && "-ml-2",
									)}
								>
									{word}
								</span>
							) : (
								<Fragment key={word.key}>
									<SentencePart part={word} ctx={ctx} />
								</Fragment>
							),
						)}
					</p>
				))}
			</div>
			<ul className="flex flex-wrap gap-4 text-xs text-muted-foreground">
				{LEGEND.map(([origin, label]) => (
					<li key={origin} className="flex items-center gap-1.5">
						<span className={cn("size-3 rounded-sm border", ORIGIN[origin])} />
						{label}
					</li>
				))}
			</ul>
		</div>
	);
}

function SentencePart({ part, ctx }: { part: Part; ctx: PartContext }) {
	const chip = cn(
		"rounded-md border px-2 py-0.5 transition-colors",
		part.code && "font-mono",
		ORIGIN[part.origin],
	);
	return (
		<Popover>
			<PopoverTrigger
				className={cn(
					chip,
					"outline-none hover:border-foreground/60 focus-visible:ring-2 focus-visible:ring-ring data-[popup-open]:border-foreground",
					part.code && "text-lg",
				)}
			>
				{part.text}
			</PopoverTrigger>
			<PopoverContent
				align="start"
				className="max-h-[min(36rem,var(--available-height))] w-[26rem] overflow-y-auto"
			>
				<PopoverHeader>
					<PopoverTitle className="flex items-center gap-2">
						<span className={cn(chip, "max-w-40 truncate text-xs")}>
							{part.text}
						</span>
						<ArrowRightIcon className="size-3 shrink-0 text-muted-foreground" />
						{part.title}
					</PopoverTitle>
					<PopoverDescription>{ORIGIN_NOTE[part.origin]}</PopoverDescription>
				</PopoverHeader>
				<div className="flex flex-col gap-3">
					<PartEditor partKey={part.key} ctx={ctx} />
				</div>
			</PopoverContent>
		</Popover>
	);
}
