import {
	Command,
	CommandGroup,
	CommandItem,
	CommandList,
} from "@nightshift/ui/components/command";
import { Popover, PopoverContent } from "@nightshift/ui/components/popover";
import { cn } from "@nightshift/ui/lib/utils";
import {
	type KeyboardEvent,
	type RefObject,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import { caretRect } from "@/shared/code";
import type { Completer, TemplateVariable } from "../../draft";

type Field = HTMLTextAreaElement | HTMLInputElement;

export type Suggestions = ReturnType<typeof useSuggestions>;

export function useSuggestions(value: string, completer: Completer) {
	const listId = useId();
	const [cursor, setCursor] = useState<number | null>(null);
	const [dismissed, setDismissed] = useState<number | null>(null);
	const [active, setActive] = useState({ query: "", index: 0 });

	const open = cursor === null ? null : completer.find(value, cursor);
	const matches = open ? completer.match(open.query) : [];
	const options = matches.flatMap((group) => group.variables);
	const shown = open !== null && options.length > 0 && dismissed !== open.start;
	const query = open?.query ?? "";
	const index = active.query === query ? active.index : 0;
	const highlighted = options[Math.min(index, options.length - 1)];
	const at = cursor ?? value.length;

	const track = (field: Field) => {
		setCursor(
			field.selectionStart === field.selectionEnd ? field.selectionStart : null,
		);
	};

	const onKeyDown = (
		event: KeyboardEvent<Field>,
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
		cursor: at,
		matches,
		highlighted,
		completed: (variable: TemplateVariable) =>
			shown && open ? completer.complete(value, at, open, variable) : null,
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
			onSelect: (event: { currentTarget: Field }) => track(event.currentTarget),
			onBlur: () => setCursor(null),
		},
	};
}

export function SuggestionList({
	field,
	suggest,
	onPick,
	atCaret = false,
}: {
	field: RefObject<Field | null>;
	suggest: Suggestions;
	onPick: (variable: TemplateVariable) => void;
	atCaret?: boolean;
}) {
	const listRef = useRef<HTMLDivElement>(null);
	const highlighted = suggest.highlighted?.text;
	useEffect(() => {
		if (!highlighted) return;
		listRef.current
			?.querySelector("[data-selected=true]")
			?.scrollIntoView({ block: "nearest" });
	}, [highlighted]);
	const cursor = suggest.cursor;

	return (
		<Popover
			open={suggest.open !== null}
			onOpenChange={(open, details) => {
				if (!open && details.reason === "escape-key") suggest.dismiss();
			}}
		>
			<PopoverContent
				anchor={
					atCaret
						? {
								getBoundingClientRect: () =>
									field.current
										? caretRect(field.current, cursor)
										: new DOMRect(),
							}
						: field
				}
				align="start"
				initialFocus={false}
				finalFocus={false}
				onMouseDown={(event) => event.preventDefault()}
				className={cn(
					"gap-0 p-0",
					atCaret ? "w-96" : "w-(--anchor-width) min-w-64",
				)}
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
