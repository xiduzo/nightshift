import {
	Field,
	FieldDescription,
	FieldLabel,
} from "@nightshift/ui/components/field";
import {
	InputGroup,
	InputGroupAddon,
	InputGroupButton,
	InputGroupTextarea,
} from "@nightshift/ui/components/input-group";
import { cn } from "@nightshift/ui/lib/utils";
import { ArrowUpIcon, SquareIcon } from "lucide-react";
import { type ReactNode, useId, useRef } from "react";
import { AgentMenus, type AgentMenusProps } from "./agent-picker";

const SEND_TITLE = "Send (Enter). Shift + Enter starts a new line.";

export function PromptInput({
	value,
	onValueChange,
	onSubmit,
	label,
	placeholder,
	hint,
	blockedBy = null,
	answering = false,
	onStop,
	allowEmpty = false,
	submitLabel,
	agent,
	tools,
	autoFocus,
	className,
	textareaClassName,
}: {
	value: string;
	onValueChange: (value: string) => void;
	onSubmit: (value: string) => void;
	label: string;
	placeholder?: string;
	hint?: string;
	blockedBy?: string | null;
	answering?: boolean;
	onStop?: () => void;
	allowEmpty?: boolean;
	submitLabel?: string;
	agent?: AgentMenusProps;
	tools?: ReactNode;
	autoFocus?: boolean;
	className?: string;
	textareaClassName?: string;
}) {
	const id = useId();
	const form = useRef<HTMLFormElement>(null);
	const canSend =
		!answering && blockedBy === null && (allowEmpty || value.trim() !== "");
	const description = blockedBy ?? hint;
	return (
		<form
			ref={form}
			className={className}
			onSubmit={(event) => {
				event.preventDefault();
				if (canSend) onSubmit(value);
			}}
		>
			<Field className="gap-1.5">
				<FieldLabel htmlFor={id} className="sr-only">
					{label}
				</FieldLabel>
				<InputGroup>
					<InputGroupTextarea
						id={id}
						autoFocus={autoFocus}
						value={value}
						placeholder={placeholder}
						aria-describedby={description ? `${id}-hint` : undefined}
						className={cn("max-h-40 min-h-16 text-sm", textareaClassName)}
						onChange={(event) => onValueChange(event.target.value)}
						onKeyDown={(event) => {
							if (
								event.key !== "Enter" ||
								event.shiftKey ||
								event.nativeEvent.isComposing
							)
								return;
							event.preventDefault();
							form.current?.requestSubmit();
						}}
					/>
					<InputGroupAddon align="block-end" className="min-w-0">
						{agent ? <AgentMenus {...agent} /> : null}
						{tools}
						{answering ? (
							<InputGroupButton
								variant="outline"
								size="icon-xs"
								className="ml-auto"
								aria-label="Stop"
								title="Stop the agent"
								onClick={onStop}
							>
								<SquareIcon />
							</InputGroupButton>
						) : submitLabel ? (
							<InputGroupButton
								type="submit"
								variant="default"
								size="xs"
								className="ml-auto"
								title={SEND_TITLE}
								disabled={!canSend}
							>
								{submitLabel}
								<ArrowUpIcon data-icon="inline-end" />
							</InputGroupButton>
						) : (
							<InputGroupButton
								type="submit"
								variant="default"
								size="icon-xs"
								className="ml-auto"
								aria-label="Send"
								title={SEND_TITLE}
								disabled={!canSend}
							>
								<ArrowUpIcon />
							</InputGroupButton>
						)}
					</InputGroupAddon>
				</InputGroup>
				{description ? (
					<FieldDescription id={`${id}-hint`} className="px-1 text-xs">
						{description}
					</FieldDescription>
				) : null}
			</Field>
		</form>
	);
}
