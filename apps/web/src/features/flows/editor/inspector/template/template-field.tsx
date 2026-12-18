import { type Flow, TEMPLATE_REF } from "@nightshift/flows";
import { Button } from "@nightshift/ui/components/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@nightshift/ui/components/collapsible";
import {
	Command,
	CommandGroup,
	CommandItem,
	CommandList,
} from "@nightshift/ui/components/command";
import { Input } from "@nightshift/ui/components/input";
import {
	NativeSelect,
	NativeSelectOption,
} from "@nightshift/ui/components/native-select";
import { Popover, PopoverContent } from "@nightshift/ui/components/popover";
import { cn } from "@nightshift/ui/lib/utils";
import { BracesIcon, ChevronRightIcon } from "lucide-react";
import {
	type KeyboardEvent,
	type ReactNode,
	type RefObject,
	useContext,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import {
	CODE_LANGUAGES,
	type CodeLanguage,
	CodeTextarea,
	guessLanguage,
} from "@/shared/code";
import {
	LARGER_FIELD,
	LargerWindow,
	LargerWindowButton,
	useLargerWindow,
} from "@/shared/larger-window";

import {
	isSuggestKey,
	PromptSuggest,
	type PromptTarget,
	selectionOf,
	useFlowAssistant,
} from "../../../assistant";
import { NodeSamplesContext } from "../../../samples";
import {
	completeTemplate,
	matchVariables,
	openTemplate,
	type TemplateVariable,
	templateVariables,
	type VariableGroup,
} from "../../draft";
import { useProjectFlowMap, useProjectFolder } from "../../project";
import type { DaemonCliTool } from "../access";
import { Field, Note, Optional } from "../form";

export function TemplateField({
	id,
	label,
	hint,
	flow,
	nodeId,
	value,
	onChange,
	placeholder,
	invalid,
	className,
	multiline = true,
	initialValue,
	required,
	assist,
	action,
	language,
	error,
	tools,
}: {
	id: string;
	label: ReactNode;
	hint?: ReactNode;
	flow: Flow;
	nodeId: string | null;
	value: string;
	onChange: (value: string) => void;
	placeholder?: string;
	invalid?: boolean;
	className?: string;
	multiline?: boolean;
	initialValue?: boolean;
	required?: boolean;
	assist?: "prompt";
	action?: ReactNode;
	language?: CodeLanguage;
	error?: string | null;
	tools?: readonly DaemonCliTool[];
}) {
	const {
		ref,
		attach,
		open: large,
		show: showLarge,
	} = useLargerWindow<HTMLTextAreaElement & HTMLInputElement>();
	const assistant = useFlowAssistant();
	const helperNode =
		assist === "prompt" && multiline && assistant !== undefined ? nodeId : null;
	const [helping, setHelping] = useState<PromptTarget | null>(null);
	const [picked, setPicked] = useState<CodeLanguage | null>(null);
	const usual = language ?? guessLanguage(value) ?? "text";
	const shown = picked ?? usual;
	const openHelper = () =>
		setHelping({ base: value, selection: selectionOf(ref.current) });
	const flows = useProjectFlowMap();
	const folder = useProjectFolder();
	const samples = useContext(NodeSamplesContext);
	const groups = templateVariables(flow, nodeId, {
		flows,
		initialValue,
		samples,
		folder,
	});

	const moveCursor = (field: HTMLTextAreaElement | null, cursor: number) => {
		requestAnimationFrame(() => {
			if (!field) return;
			field.focus();
			field.setSelectionRange(cursor, cursor);
		});
	};

	const insertText = (text: string, back = 0) => {
		const field = ref.current;
		const start = field?.selectionStart ?? value.length;
		const end = field?.selectionEnd ?? value.length;
		onChange(value.slice(0, start) + text + value.slice(end));
		moveCursor(field, start + text.length - back);
	};
	const insert = (variable: TemplateVariable) =>
		insertText(variable.text, variable.json ? 2 : 0);

	const suggest = useTemplateSuggestions(value, groups);
	const complete = (variable: TemplateVariable) => {
		if (!suggest.open) return;
		const next = completeTemplate(
			value,
			suggest.cursor,
			suggest.open,
			variable,
		);
		onChange(next.text);
		moveCursor(ref.current, next.cursor);
	};

	const describedBy = hint || error ? `${id}-hint` : undefined;

	const editor = multiline ? (
		<div className="relative">
			<CodeTextarea
				ref={attach}
				id={id}
				value={value}
				placeholder={placeholder}
				language={shown}
				marks={TEMPLATE_REF}
				className={cn(
					"min-h-28 font-mono text-xs leading-relaxed",
					large ? LARGER_FIELD : "max-h-80 pr-9",
					className,
				)}
				spellCheck={shown === "markdown" || shown === "text"}
				aria-invalid={invalid || Boolean(error)}
				aria-required={required}
				aria-describedby={describedBy}
				aria-keyshortcuts={helperNode !== null ? "Meta+I Control+I" : undefined}
				{...suggest.fieldProps}
				onChange={(event) => {
					onChange(event.target.value);
					suggest.track(event.target);
				}}
				onKeyDown={(event) => {
					if (helperNode !== null && isSuggestKey(event)) {
						event.preventDefault();
						openHelper();
						return;
					}
					suggest.onKeyDown(event, complete);
				}}
			/>
			{large ? null : <LargerWindowButton onClick={() => showLarge(true)} />}
		</div>
	) : (
		<Input
			ref={ref}
			id={id}
			value={value}
			placeholder={placeholder}
			className={cn("font-mono text-xs", className)}
			spellCheck={false}
			aria-invalid={invalid || Boolean(error)}
			aria-required={required}
			aria-describedby={describedBy}
			{...suggest.fieldProps}
			onChange={(event) => {
				onChange(event.target.value);
				suggest.track(event.target);
			}}
			onKeyDown={(event) => suggest.onKeyDown(event, complete)}
		/>
	);
	const helpers = (
		<>
			{helperNode !== null ? (
				<PromptSuggest
					nodeId={helperNode}
					value={value}
					target={helping}
					onOpen={openHelper}
					onClose={() => setHelping(null)}
					field={ref}
				/>
			) : null}
			{action ? <div className="self-start">{action}</div> : null}
		</>
	);
	const extras = (
		<>
			<TemplateSuggestions anchor={ref} suggest={suggest} onPick={complete} />
			<TemplateVariables
				groups={groups}
				tools={tools}
				onInsert={insert}
				onInsertTool={(name) => insertText(name)}
			/>
		</>
	);

	return (
		<div className="flex flex-col gap-2">
			<Field
				id={id}
				label={
					required ? (
						<>
							{label}
							<Optional>required</Optional>
						</>
					) : (
						label
					)
				}
				hint={hint}
				error={error}
			>
				{large ? null : (
					<>
						{editor}
						{helpers}
					</>
				)}
			</Field>
			{large ? null : extras}
			<LargerWindow
				open={large}
				onOpenChange={showLarge}
				title={label}
				field={ref}
				footer={
					<NativeSelect
						size="sm"
						aria-label="Highlight as"
						value={picked ?? ""}
						onChange={(event) =>
							setPicked((event.target.value || null) as CodeLanguage | null)
						}
					>
						<NativeSelectOption value="">
							{`${language ? "Usual" : "Guess"}: ${labelOf(usual)}`}
						</NativeSelectOption>
						{CODE_LANGUAGES.map((entry) => (
							<NativeSelectOption key={entry.value} value={entry.value}>
								{entry.label}
							</NativeSelectOption>
						))}
					</NativeSelect>
				}
			>
				{editor}
				{helpers}
				{extras}
			</LargerWindow>
		</div>
	);
}

function labelOf(language: CodeLanguage): string {
	return CODE_LANGUAGES.find((entry) => entry.value === language)?.label ?? "";
}

function TemplateVariables({
	groups,
	tools,
	onInsert,
	onInsertTool,
}: {
	groups: readonly VariableGroup[];
	tools: readonly DaemonCliTool[] | undefined;
	onInsert: (variable: TemplateVariable) => void;
	onInsertTool: (name: string) => void;
}) {
	const withTools = tools !== undefined && tools.length > 0;
	return (
		<Collapsible className="rounded-lg border border-dashed">
			<CollapsibleTrigger
				render={
					<Button
						variant="ghost"
						size="xs"
						className="group/vars h-7 w-full justify-start rounded-[inherit] font-normal text-muted-foreground"
					/>
				}
			>
				<ChevronRightIcon
					className="transition-transform group-data-panel-open/vars:rotate-90 motion-reduce:transition-none"
					aria-hidden="true"
				/>
				<BracesIcon aria-hidden="true" />
				{withTools
					? "Template variables and CLI tools · click to insert"
					: "Template variables · click to insert"}
			</CollapsibleTrigger>
			<CollapsibleContent className="flex flex-col gap-3 border-t border-dashed px-2.5 py-2.5">
				<VariableList
					groups={groups}
					tools={withTools ? tools : []}
					onInsert={onInsert}
					onInsertTool={onInsertTool}
				/>
				<Note>
					A value marked <code>.…</code> holds JSON: add a path, such as{" "}
					<code>{"{{planner.data.tasks}}"}</code> or{" "}
					<code>{"{{item.title}}"}</code>. A node that has not run yet gives an
					empty value.
				</Note>
			</CollapsibleContent>
		</Collapsible>
	);
}

function VariableList({
	groups,
	tools,
	onInsert,
	onInsertTool,
}: {
	groups: readonly VariableGroup[];
	tools: readonly DaemonCliTool[];
	onInsert: (variable: TemplateVariable) => void;
	onInsertTool: (name: string) => void;
}) {
	return (
		<dl className="flex flex-col gap-2.5">
			{groups.map(({ scope, variables }) => (
				<div key={scope} className="flex flex-col gap-1.5">
					<dt className="font-mono text-[11px] text-muted-foreground">
						{scope}
					</dt>
					<dd className="flex flex-wrap gap-1">
						{variables.map((variable) => (
							<Button
								key={variable.text}
								variant="outline"
								size="xs"
								className="h-6 px-1.5 font-mono text-[11px] font-normal"
								onClick={() => onInsert(variable)}
								title={[
									`Insert ${variable.text}`,
									variable.json
										? `Holds JSON: add a path, for example ${variable.text.slice(0, -2)}.name}}`
										: null,
									variable.description ?? null,
									variable.sample ? `Last run: ${variable.sample}` : null,
								]
									.filter(Boolean)
									.join("\n")}
							>
								{variable.label}
								{variable.json ? (
									<span className="text-muted-foreground">.…</span>
								) : null}
							</Button>
						))}
					</dd>
				</div>
			))}
			{tools.length > 0 ? (
				<div className="flex flex-col gap-1.5">
					<dt className="text-[11px] text-muted-foreground">CLI tools</dt>
					<dd className="flex flex-wrap gap-1">
						{tools.map((tool) => (
							<Button
								key={tool.name}
								variant="outline"
								size="xs"
								className="h-6 px-1.5 font-mono text-[11px] font-normal"
								onClick={() => onInsertTool(tool.name)}
								title={[
									`Insert ${tool.name}. It runs ${tool.program ?? tool.name} signed in.`,
									tool.description,
								]
									.filter(Boolean)
									.join("\n")}
							>
								{tool.name}
							</Button>
						))}
					</dd>
				</div>
			) : null}
		</dl>
	);
}

type Suggestions = ReturnType<typeof useTemplateSuggestions>;

function useTemplateSuggestions(
	value: string,
	groups: readonly VariableGroup[],
) {
	const listId = useId();
	const [cursor, setCursor] = useState<number | null>(null);
	const [dismissed, setDismissed] = useState<number | null>(null);
	const [active, setActive] = useState({ query: "", index: 0 });

	const open = cursor === null ? null : openTemplate(value, cursor);
	const matches = open ? matchVariables(groups, open.query) : [];
	const options = matches.flatMap((group) => group.variables);
	const shown = open !== null && options.length > 0 && dismissed !== open.start;
	const query = open?.query ?? "";
	const index = active.query === query ? active.index : 0;
	const highlighted = options[Math.min(index, options.length - 1)];

	const track = (field: HTMLTextAreaElement | HTMLInputElement) => {
		setCursor(
			field.selectionStart === field.selectionEnd ? field.selectionStart : null,
		);
	};

	const onKeyDown = (
		event: KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>,
		pick: (variable: TemplateVariable) => void,
	) => {
		if (!shown || !open) return;
		if (event.key === "ArrowDown" || event.key === "ArrowUp") {
			event.preventDefault();
			const step = event.key === "ArrowDown" ? 1 : -1;
			setActive({
				query,
				index:
					(Math.min(index, options.length - 1) + step + options.length) %
					options.length,
			});
		} else if ((event.key === "Enter" || event.key === "Tab") && highlighted) {
			event.preventDefault();
			pick(highlighted);
		} else if (event.key === "Escape") {
			event.preventDefault();
			event.stopPropagation();
			setDismissed(open.start);
		}
	};

	return {
		listId,
		open: shown ? open : null,
		cursor: cursor ?? value.length,
		matches,
		highlighted,
		point: (text: string) =>
			setActive({
				query,
				index: Math.max(
					0,
					options.findIndex((option) => option.text === text),
				),
			}),
		dismiss: () => open && setDismissed(open.start),
		track,
		onKeyDown,
		fieldProps: {
			autoComplete: "off",
			"aria-autocomplete": "list" as const,
			"aria-controls": shown ? listId : undefined,
			onSelect: (event: {
				currentTarget: HTMLTextAreaElement | HTMLInputElement;
			}) => track(event.currentTarget),
			onBlur: () => setCursor(null),
		},
	};
}

function TemplateSuggestions({
	anchor,
	suggest,
	onPick,
}: {
	anchor: RefObject<HTMLElement | null>;
	suggest: Suggestions;
	onPick: (variable: TemplateVariable) => void;
}) {
	const listRef = useRef<HTMLDivElement>(null);
	const highlighted = suggest.highlighted?.text;
	useEffect(() => {
		if (!highlighted) return;
		listRef.current
			?.querySelector("[data-selected=true]")
			?.scrollIntoView({ block: "nearest" });
	}, [highlighted]);

	return (
		<Popover
			open={suggest.open !== null}
			onOpenChange={(open, details) => {
				if (!open && details.reason === "escape-key") suggest.dismiss();
			}}
		>
			<PopoverContent
				anchor={anchor}
				align="start"
				initialFocus={false}
				finalFocus={false}
				onMouseDown={(event) => event.preventDefault()}
				className="w-(--anchor-width) min-w-64 gap-0 p-0"
			>
				<Command
					value={highlighted ?? ""}
					onValueChange={suggest.point}
					shouldFilter={false}
					className="rounded-md!"
				>
					<CommandList id={suggest.listId} ref={listRef} className="max-h-60">
						{suggest.matches.map(({ scope, variables }) => (
							<CommandGroup key={scope} heading={scope}>
								{variables.map((variable) => (
									<CommandItem
										key={variable.text}
										value={variable.text}
										onSelect={() => onPick(variable)}
										className="font-mono text-xs"
									>
										<span className="truncate">{variable.text}</span>
										{variable.sample || variable.description ? (
											<span
												className="ml-auto max-w-[50%] truncate font-sans text-muted-foreground"
												title={
													variable.sample
														? `Last run: ${variable.sample}`
														: variable.description
												}
											>
												{variable.sample ?? variable.description}
											</span>
										) : null}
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
