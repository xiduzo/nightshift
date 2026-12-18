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
import { ArrowRightIcon, Maximize2Icon } from "lucide-react";
import { Fragment, useMemo, useState } from "react";
import { GradeTile } from "../../assistant";
import { useStepChange } from "../../chat";
import { ChangeBox } from "./change-box";
import { CodeScreen } from "./code-screen";
import {
	type FullText,
	fullTextOf,
	lineCount,
	outputTextOf,
} from "./full-text";
import {
	type PartContext,
	type PartEdit,
	PartEditor,
	useNodeEnergy,
} from "./parts";
import type { Origin, Part, Sentence } from "./sentence-model";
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

function picksFor(node: FlowNode, looks: ReadonlySet<string>): string[] {
	return [
		looks.has(`no-limit:${node.id}`)
			? "Add a time limit that fits its runs"
			: null,
		looks.has(`same-answer:${node.id}`)
			? "Let it pick the usual answer when nobody answers"
			: null,
		node.type === "agent" ? "Make it cheaper" : null,
		node.type === "agent" ? "Make it faster" : "Make it clearer",
	].filter((pick): pick is string => pick !== null);
}

function partTexts(sentence: Sentence): Map<string, string> {
	return new Map(
		sentence
			.flat()
			.flatMap((word) =>
				typeof word === "string" ? [] : [[word.key, word.text]],
			),
	);
}

export function NodeSentence({
	projectId,
	flowName,
	node,
	flow,
	routes,
	looks,
	edit,
}: {
	projectId: string;
	flowName: string;
	node: FlowNode;
	flow: Flow;
	routes: FlowRoutes | undefined;
	looks: ReadonlySet<string>;
	edit: PartEdit | undefined;
}) {
	const profileName = useProfileNames(projectId);
	const facts = routes?.stations[node.id];
	const change = useStepChange(projectId, flowName);
	const ready = change.state.status === "ready" ? change.state : null;
	const proposed = ready?.proposal.flow.nodes.find(
		(each) => each.id === node.id,
	);
	const shownFlow = ready?.proposal.flow ?? flow;
	const shownNode = proposed ?? node;
	const current = useMemo(
		() => sentenceOf(node, { flow, facts, profileName, look: looks }),
		[node, flow, facts, profileName, looks],
	);
	const sentence = useMemo(
		() =>
			shownNode === node && shownFlow === flow
				? current
				: sentenceOf(shownNode, {
						flow: shownFlow,
						facts,
						profileName,
						look: looks,
					}),
		[current, shownNode, shownFlow, node, flow, facts, profileName, looks],
	);
	const before = useMemo(() => partTexts(current), [current]);
	const lit = (part: Part) =>
		ready !== null && before.get(part.key) !== part.text;
	const ctx: PartContext = {
		projectId,
		flow: shownFlow,
		node: shownNode,
		facts,
		runs: routes?.runs ?? 0,
		edit: ready ? undefined : edit,
		profileName,
	};
	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-6 pb-4">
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
										<SentencePart part={word} ctx={ctx} lit={lit(word)} />
									</Fragment>
								),
							)}
						</p>
					))}
				</div>
				<ul className="mt-auto flex flex-wrap gap-4 text-xs text-muted-foreground">
					{LEGEND.map(([origin, label]) => (
						<li key={origin} className="flex items-center gap-1.5">
							<span
								className={cn("size-3 rounded-sm border", ORIGIN[origin])}
							/>
							{label}
						</li>
					))}
				</ul>
			</div>
			{edit ? (
				<div className="max-h-[60%] shrink-0 overflow-y-auto border-t px-6 py-4">
					<ChangeBox
						node={node}
						picks={picksFor(node, looks)}
						runs={routes?.runs ?? 0}
						change={change.state}
						onAsk={(text, agent) => change.ask(node.id, text, flow, agent)}
						onDone={change.stop}
					/>
				</div>
			) : null}
		</div>
	);
}

function SentencePart({
	part,
	ctx,
	lit,
}: {
	part: Part;
	ctx: PartContext;
	lit: boolean;
}) {
	const chip = cn(
		"rounded-md border px-2 py-0.5 transition-colors",
		part.code && "font-mono",
		ORIGIN[part.origin],
	);
	const energy = useNodeEnergy(ctx.projectId)(ctx.node);
	const [open, setOpen] = useState(false);
	const [screen, setScreen] = useState(false);
	const full = fullTextOf(ctx.node, part.key);
	if (full)
		return <FullPart part={part} ctx={ctx} lit={lit} full={full} chip={chip} />;
	const output = part.key === "output" ? outputTextOf(ctx.node) : null;
	const partCtx: PartContext = output
		? {
				...ctx,
				openFullScreen: () => {
					setOpen(false);
					setScreen(true);
				},
			}
		: ctx;
	return (
		<>
			<Popover open={open} onOpenChange={setOpen}>
				<PopoverTrigger
					className={cn(
						chip,
						"outline-none hover:border-foreground/60 focus-visible:ring-2 focus-visible:ring-ring data-[popup-open]:border-foreground",
						part.code && "text-lg",
						lit && "ring-2 ring-primary ring-offset-2 ring-offset-background",
						part.key === "profile" &&
							energy &&
							"inline-flex items-center gap-1.5",
					)}
				>
					{part.key === "profile" && energy ? (
						<GradeTile grade={energy.grade} />
					) : null}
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
						<PartEditor partKey={part.key} title={part.title} ctx={partCtx} />
					</div>
				</PopoverContent>
			</Popover>
			{output ? (
				<CodeScreen
					open={screen}
					onOpenChange={setScreen}
					partKey={part.key}
					title={part.title}
					full={output}
					ctx={ctx}
				/>
			) : null}
		</>
	);
}

function FullPart({
	part,
	ctx,
	lit,
	full,
	chip,
}: {
	part: Part;
	ctx: PartContext;
	lit: boolean;
	full: FullText;
	chip: string;
}) {
	const [open, setOpen] = useState(false);
	const lines = lineCount(full.text);
	return (
		<>
			<button
				type="button"
				title={`Open ${part.title.toLowerCase()} in full screen`}
				onClick={() => setOpen(true)}
				className={cn(
					chip,
					"inline-flex items-baseline gap-2 outline-none hover:border-foreground/60 focus-visible:ring-2 focus-visible:ring-ring",
					part.code && "text-lg",
					lit && "ring-2 ring-primary ring-offset-2 ring-offset-background",
				)}
			>
				{part.text}
				{lines > 1 ? (
					<span className="font-mono text-xs text-muted-foreground">
						{lines} lines
					</span>
				) : null}
				<Maximize2Icon
					className="size-3.5 self-center text-muted-foreground"
					aria-hidden="true"
				/>
			</button>
			<CodeScreen
				open={open}
				onOpenChange={setOpen}
				partKey={part.key}
				title={part.title}
				full={full}
				ctx={ctx}
			/>
		</>
	);
}
