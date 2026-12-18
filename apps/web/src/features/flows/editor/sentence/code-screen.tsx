import { NODE_FAMILY, type SuggestionKind } from "@nightshift/flows";
import { Button } from "@nightshift/ui/components/button";
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "@nightshift/ui/components/command";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "@nightshift/ui/components/dialog";
import { Kbd } from "@nightshift/ui/components/kbd";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@nightshift/ui/components/popover";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@nightshift/ui/components/tabs";
import { cn } from "@nightshift/ui/lib/utils";
import { BracesIcon, ChevronRightIcon, Minimize2Icon } from "lucide-react";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { CODE_LANGUAGES, CodeTextarea } from "@/shared/code";
import { formatSpan } from "@/shared/format";
import { Markdown } from "@/shared/markdown";
import { lineDiff, PartSuggest } from "../../assistant";
import { FAMILY_TILE, nodeMeta } from "../../node-kinds";
import { median } from "../../routes";
import { NodeSamplesContext } from "../../samples";
import {
	ruleCompleter,
	ruleGroups,
	type TemplateVariable,
	templateCompleter,
	templateVariables,
	type VariableGroup,
} from "../draft";
import { SuggestionList, useSuggestions } from "../inspector";
import { useProjectFlowMap, useProjectFolder } from "../project";
import { type FullText, lineCount } from "./full-text";
import { OutputFields, type PartContext, ReadsPart } from "./parts";

const SUGGESTS: Record<string, SuggestionKind> = {
	prompt: "prompt",
	command: "command",
	start: "command",
	expression: "expression",
	rule: "rules",
	output: "output",
};

export function CodeScreen({
	open,
	onOpenChange,
	partKey,
	title,
	full,
	ctx,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	partKey: string;
	title: string;
	full: FullText;
	ctx: PartContext;
}) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent
				showCloseButton={false}
				className="flex h-[calc(100svh-2rem)] max-w-[calc(100vw-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[calc(100vw-2rem)]"
			>
				{open ? (
					<Screen
						partKey={partKey}
						title={title}
						full={full}
						ctx={ctx}
						onClose={() => onOpenChange(false)}
					/>
				) : null}
			</DialogContent>
		</Dialog>
	);
}

function Screen({
	partKey,
	title,
	full,
	ctx,
	onClose,
}: {
	partKey: string;
	title: string;
	full: FullText;
	ctx: PartContext;
	onClose: () => void;
}) {
	const { node, edit } = ctx;
	const [opening] = useState(full.text);
	const field = useRef<HTMLTextAreaElement>(null);
	const [text, setText] = useState(full.text);
	const sent = useRef(full.text);
	useEffect(() => {
		if (full.text === sent.current) return;
		sent.current = full.text;
		setText(full.text);
	}, [full.text]);
	const problem = full.problem?.(text) ?? null;
	const write = edit
		? (next: string) => {
				setText(next);
				if (full.problem?.(next)) return;
				sent.current = full.saved?.(next) ?? next;
				edit.node((current) => full.write(current, next));
			}
		: undefined;
	const diff = useMemo(() => lineDiff(opening, text), [opening, text]);
	const added = diff.filter((line) => line.kind === "added").length;
	const removed = diff.filter((line) => line.kind === "removed").length;
	const meta = nodeMeta(node);
	const Icon = meta.icon;
	const suggest = SUGGESTS[partKey];
	const lines = Math.max(1, lineCount(text));
	const rule = full.language === "jsonata";
	const reads = useReads(ctx);
	const shown = useMemo(
		() => (rule ? ruleGroups(reads) : reads),
		[rule, reads],
	);
	const completer = useMemo(
		() => (rule ? ruleCompleter(reads) : templateCompleter(reads)),
		[rule, reads],
	);
	const completion = useSuggestions(text, completer);

	const moveCursor = (cursor: number) =>
		requestAnimationFrame(() => {
			field.current?.focus();
			field.current?.setSelectionRange(cursor, cursor);
		});
	const insert = (value: string) => {
		const area = field.current;
		const start = area?.selectionStart ?? text.length;
		const end = area?.selectionEnd ?? text.length;
		write?.(text.slice(0, start) + value + text.slice(end));
		moveCursor(start + value.length);
	};
	const complete = (variable: TemplateVariable) => {
		const next = completion.completed(variable);
		if (!next) return;
		write?.(next.text);
		moveCursor(next.cursor);
	};

	return (
		<>
			<header className="flex items-center gap-3 border-b px-5 py-3">
				<span
					className={cn(
						"flex size-8 items-center justify-center rounded-md",
						FAMILY_TILE[NODE_FAMILY[node.type]],
					)}
				>
					<Icon className="size-4" aria-hidden="true" />
				</span>
				<DialogTitle className="flex items-center gap-2 text-base font-normal">
					<span className="text-muted-foreground">
						{node.label?.trim() || node.id}
					</span>
					<ChevronRightIcon className="size-4 text-muted-foreground" />
					<span className="font-medium">{title}</span>
				</DialogTitle>
				<DialogDescription className="sr-only">
					Edit {title.toLowerCase()} in full screen.
				</DialogDescription>
				<span className="ml-auto text-xs text-muted-foreground">
					{added + removed > 0
						? `${added + removed} ${added + removed === 1 ? "line" : "lines"} changed`
						: null}
				</span>
				<Button variant="outline" size="sm" onClick={onClose}>
					<Minimize2Icon data-icon="inline-start" />
					Exit full screen
					<Kbd>Esc</Kbd>
				</Button>
				<Button size="sm" onClick={onClose}>
					Done
				</Button>
			</header>
			<div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_26rem]">
				<Tabs
					defaultValue={partKey === "output" ? "fields" : "edit"}
					className="flex min-h-0 flex-col gap-0"
				>
					<div className="flex items-center gap-2 border-b px-4 py-2">
						{write && shown.length > 0 ? (
							<InsertData groups={shown} onInsert={insert} />
						) : null}
						<TabsList className="ml-auto">
							{partKey === "output" ? (
								<TabsTrigger value="fields">Fields</TabsTrigger>
							) : null}
							<TabsTrigger value="edit">
								{full.language === "json" ? "JSON" : "Edit"}
							</TabsTrigger>
							{full.language === "markdown" ? (
								<TabsTrigger value="preview">Preview</TabsTrigger>
							) : null}
							<TabsTrigger value="changes">Changes</TabsTrigger>
						</TabsList>
					</div>
					<TabsContent value="edit" className="min-h-0 flex-1 overflow-auto">
						<div className="grid min-h-full grid-cols-[auto_minmax(0,1fr)]">
							<div
								aria-hidden="true"
								className="py-4 pr-3 pl-5 text-right font-mono text-sm leading-6 text-muted-foreground/60 select-none"
							>
								{Array.from({ length: lines }, (_, index) => (
									<div key={index}>{index + 1}</div>
								))}
							</div>
							<CodeTextarea
								ref={field}
								aria-label={title}
								value={text}
								language={full.language}
								readOnly={!write}
								aria-invalid={problem !== null}
								autoFocus
								spellCheck={full.language === "markdown"}
								{...completion.fieldProps}
								onChange={(event) => {
									write?.(event.target.value);
									completion.track(event.target);
								}}
								onKeyDown={(event) => completion.onKeyDown(event, complete)}
								className="min-h-full rounded-none border-0 px-3 py-4 font-mono text-sm leading-6 [overflow-wrap:normal] whitespace-pre shadow-none focus-visible:ring-0 md:text-sm dark:bg-transparent"
							/>
							{write ? (
								<SuggestionList
									field={field}
									suggest={completion}
									onPick={complete}
									atCaret
								/>
							) : null}
						</div>
					</TabsContent>
					{partKey === "output" ? (
						<TabsContent
							value="fields"
							className="min-h-0 flex-1 overflow-auto px-8 py-6"
						>
							<div className="flex max-w-2xl flex-col gap-3">
								<OutputFields ctx={ctx} />
							</div>
						</TabsContent>
					) : null}
					<TabsContent
						value="preview"
						className="min-h-0 flex-1 overflow-auto px-8 py-6"
					>
						<Markdown text={text} className="max-w-3xl" />
					</TabsContent>
					<TabsContent
						value="changes"
						className="min-h-0 flex-1 overflow-auto py-4"
					>
						{added + removed === 0 ? (
							<p className="px-5 text-sm text-muted-foreground">
								Nothing changed since you opened it.
							</p>
						) : (
							<pre className="font-mono text-sm leading-6">
								{diff.map((line, index) => (
									<div
										key={index}
										className={cn(
											"px-5 whitespace-pre-wrap",
											line.kind === "added" && "bg-status-finished/10",
											line.kind === "removed" &&
												"bg-destructive/10 text-muted-foreground",
										)}
									>
										<span aria-hidden="true" className="mr-3 select-none">
											{line.kind === "added"
												? "+"
												: line.kind === "removed"
													? "−"
													: " "}
										</span>
										{line.text}
									</div>
								))}
							</pre>
						)}
					</TabsContent>
					<footer className="flex gap-6 border-t px-5 py-2 text-xs text-muted-foreground">
						<span>
							{
								CODE_LANGUAGES.find((each) => each.value === full.language)
									?.label
							}
						</span>
						<span>
							{lines} {lines === 1 ? "line" : "lines"}
						</span>
						{reads.length > 0 ? (
							<span>
								Reads{" "}
								{reads.reduce((sum, group) => sum + group.variables.length, 0)}{" "}
								values
							</span>
						) : null}
						{problem ? (
							<span className="text-destructive">{problem}</span>
						) : full.hint ? (
							<span>{full.hint}</span>
						) : null}
						{added + removed > 0 ? (
							<span className="text-primary">
								Your change: +{added} −{removed}
							</span>
						) : null}
					</footer>
				</Tabs>
				<aside className="hidden min-h-0 flex-col border-l lg:flex">
					<Tabs
						defaultValue={suggest ? "agent" : "data"}
						className="flex min-h-0 flex-1 flex-col gap-0"
					>
						<div className="border-b px-4 py-2">
							<TabsList>
								{suggest ? (
									<TabsTrigger value="agent">Agent</TabsTrigger>
								) : null}
								<TabsTrigger value="data">Data</TabsTrigger>
								<TabsTrigger value="runs">Runs</TabsTrigger>
							</TabsList>
						</div>
						{suggest ? (
							<TabsContent
								value="agent"
								className="flex min-h-0 flex-1 flex-col justify-end overflow-y-auto p-4"
							>
								{edit ? (
									<PartSuggest node={node} kind={suggest} about={title} />
								) : null}
							</TabsContent>
						) : null}
						<TabsContent
							value="data"
							className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4"
						>
							<ReadsPart ctx={ctx} />
						</TabsContent>
						<TabsContent
							value="runs"
							className="min-h-0 flex-1 overflow-y-auto p-4"
						>
							<RunFacts ctx={ctx} />
						</TabsContent>
					</Tabs>
				</aside>
			</div>
		</>
	);
}

function useReads(ctx: PartContext) {
	const flows = useProjectFlowMap();
	const folder = useProjectFolder();
	const samples = useContext(NodeSamplesContext);
	return useMemo(
		() =>
			templateVariables(ctx.flow, ctx.node.id, {
				flows,
				samples,
				folder,
			}).filter((group) => group.variables.length > 0),
		[ctx.flow, ctx.node.id, flows, samples, folder],
	);
}

function InsertData({
	groups,
	onInsert,
}: {
	groups: readonly VariableGroup[];
	onInsert: (text: string) => void;
}) {
	const [open, setOpen] = useState(false);
	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger render={<Button variant="ghost" size="sm" />}>
				<BracesIcon data-icon="inline-start" />
				Insert data
			</PopoverTrigger>
			<PopoverContent align="start" className="w-80 p-0">
				<Command>
					<CommandInput placeholder="Find a value…" />
					<CommandList className="max-h-72">
						<CommandEmpty>No value found.</CommandEmpty>
						{groups.map((group) => (
							<CommandGroup key={group.scope} heading={group.scope}>
								{group.variables.map((variable) => (
									<CommandItem
										key={variable.text}
										value={`${variable.label} ${variable.text}`}
										onSelect={() => {
											onInsert(variable.text);
											setOpen(false);
										}}
									>
										<span className="truncate font-mono text-xs">
											{variable.text}
										</span>
									</CommandItem>
								))}
							</CommandGroup>
						))}
					</CommandList>
				</Command>
			</PopoverContent>
		</Popover>
	);
}

function RunFacts({ ctx }: { ctx: PartContext }) {
	const facts = ctx.facts;
	if (!facts || facts.visits === 0)
		return (
			<p className="text-sm text-muted-foreground">
				No run passed this step yet.
			</p>
		);
	const usual = median(facts.ms);
	const outcomes = Object.entries(facts.outcomes).sort((a, b) => b[1] - a[1]);
	return (
		<div className="flex flex-col gap-4 text-sm">
			<p>
				{facts.visits} {facts.visits === 1 ? "visit" : "visits"} in {facts.runs}{" "}
				{facts.runs === 1 ? "run" : "runs"}
				{usual === null ? "" : `, usually ${formatSpan(usual)}`}.
			</p>
			<ul className="flex flex-col gap-1">
				{outcomes.map(([outcome, count]) => (
					<li key={outcome} className="flex justify-between font-mono text-xs">
						<span>{outcome}</span>
						<span className="text-muted-foreground tabular-nums">{count}×</span>
					</li>
				))}
			</ul>
		</div>
	);
}
