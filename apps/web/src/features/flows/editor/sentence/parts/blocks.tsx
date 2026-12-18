import { Badge } from "@nightshift/ui/components/badge";
import {
	Command,
	CommandEmpty,
	CommandInput,
	CommandItem,
	CommandList,
} from "@nightshift/ui/components/command";
import {
	Field,
	FieldContent,
	FieldDescription,
	FieldLabel,
	FieldTitle,
} from "@nightshift/ui/components/field";
import { Input } from "@nightshift/ui/components/input";
import {
	InputGroup,
	InputGroupAddon,
	InputGroupButton,
	InputGroupInput,
} from "@nightshift/ui/components/input-group";
import {
	NativeSelect,
	NativeSelectOption,
} from "@nightshift/ui/components/native-select";
import {
	RadioGroup,
	RadioGroupItem,
} from "@nightshift/ui/components/radio-group";
import { Switch } from "@nightshift/ui/components/switch";
import { Textarea } from "@nightshift/ui/components/textarea";
import {
	ToggleGroup,
	ToggleGroupItem,
} from "@nightshift/ui/components/toggle-group";
import { cn } from "@nightshift/ui/lib/utils";
import { CheckIcon, PlusIcon, XIcon } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { formatSpan } from "@/shared/format";

export function Fact({
	children,
	look,
}: {
	children: ReactNode;
	look?: boolean;
}) {
	return (
		<p
			className={cn(
				"text-xs",
				look ? "text-outcome-orange" : "text-muted-foreground",
			)}
		>
			{children}
		</p>
	);
}

export type Choice = {
	value: string;
	label: string;
	detail?: string;
	look?: boolean;
	mark?: ReactNode;
};

export function ChoiceList({
	choices,
	value,
	onPick,
	search,
	empty = "Nothing found.",
}: {
	choices: readonly Choice[];
	value: string | undefined;
	onPick: (value: string) => void;
	search?: string;
	empty?: string;
}) {
	return (
		<Command className="rounded-md border">
			{search ? <CommandInput placeholder={search} /> : null}
			<CommandList className="max-h-56">
				<CommandEmpty>{empty}</CommandEmpty>
				{choices.map((choice) => (
					<CommandItem
						key={choice.value}
						value={`${choice.label} ${choice.value}`}
						onSelect={() => onPick(choice.value)}
						className="items-start"
					>
						{choice.mark ? <span className="mt-0.5">{choice.mark}</span> : null}
						<div className="flex min-w-0 flex-1 flex-col">
							<span className="truncate">{choice.label}</span>
							{choice.detail ? (
								<span
									className={cn(
										"truncate text-xs",
										choice.look
											? "text-outcome-orange"
											: "text-muted-foreground",
									)}
								>
									{choice.detail}
								</span>
							) : null}
						</div>
						{choice.value === value ? (
							<CheckIcon className="ml-auto size-4" aria-label="Chosen" />
						) : null}
					</CommandItem>
				))}
			</CommandList>
		</Command>
	);
}

export function Segmented({
	label,
	options,
	value,
	onChange,
}: {
	label: string;
	options: readonly { value: string; label: string }[];
	value: string;
	onChange: (value: string) => void;
}) {
	return (
		<ToggleGroup
			aria-label={label}
			variant="outline"
			size="sm"
			spacing={0}
			className="w-full"
			value={[value]}
			onValueChange={(next) => {
				const [picked] = next;
				if (picked !== undefined) onChange(picked);
			}}
		>
			{options.map((option) => (
				<ToggleGroupItem
					key={option.value}
					value={option.value}
					className="flex-1"
				>
					{option.label}
				</ToggleGroupItem>
			))}
		</ToggleGroup>
	);
}

export type Card = {
	value: string;
	label: string;
	detail: string;
	badge?: string;
};

export function RadioCards({
	label,
	cards,
	value,
	onChange,
}: {
	label: string;
	cards: readonly Card[];
	value: string;
	onChange: (value: string) => void;
}) {
	const id = useId();
	return (
		<RadioGroup
			aria-label={label}
			value={value}
			onValueChange={(next) => onChange(String(next))}
		>
			{cards.map((card) => (
				<FieldLabel key={card.value} htmlFor={`${id}-${card.value}`}>
					<Field orientation="horizontal">
						<RadioGroupItem value={card.value} id={`${id}-${card.value}`} />
						<FieldContent>
							<FieldTitle>
								{card.label}
								{card.badge ? (
									<Badge variant="outline" className="ml-auto">
										{card.badge}
									</Badge>
								) : null}
							</FieldTitle>
							<FieldDescription>{card.detail}</FieldDescription>
						</FieldContent>
					</Field>
				</FieldLabel>
			))}
		</RadioGroup>
	);
}

const UNITS = { min: 1, h: 60 } as const;
type Unit = keyof typeof UNITS;

export function Duration({
	label,
	value,
	presets,
	onChange,
	none,
}: {
	label: string;
	value: number | undefined;
	presets: readonly number[];
	onChange: (minutes: number | undefined) => void;
	none?: string;
}) {
	const [unit, setUnit] = useState<Unit>(
		value !== undefined && value >= 60 && value % 60 === 0 ? "h" : "min",
	);
	const shown = value === undefined ? "" : String(value / UNITS[unit]);
	return (
		<div className="flex flex-col gap-2">
			<div className="flex gap-2">
				<Input
					aria-label={label}
					type="number"
					min={1}
					inputMode="numeric"
					placeholder={none ?? "–"}
					value={shown}
					onChange={(event) => {
						const amount = Number(event.target.value);
						onChange(
							event.target.value === "" || !(amount > 0)
								? undefined
								: Math.max(1, Math.round(amount * UNITS[unit])),
						);
					}}
					className="w-24"
				/>
				<NativeSelect
					aria-label="Unit"
					value={unit}
					onChange={(event) => setUnit(event.target.value as Unit)}
				>
					<NativeSelectOption value="min">min</NativeSelectOption>
					<NativeSelectOption value="h">h</NativeSelectOption>
				</NativeSelect>
			</div>
			<Presets
				label={label}
				presets={presets}
				value={value}
				onChange={onChange}
				none={none}
			/>
		</div>
	);
}

export function Presets({
	label,
	presets,
	value,
	onChange,
	none,
}: {
	label: string;
	presets: readonly number[];
	value: number | undefined;
	onChange: (minutes: number | undefined) => void;
	none?: string;
}) {
	return (
		<ToggleGroup
			aria-label={`${label} presets`}
			variant="outline"
			size="sm"
			value={[value === undefined ? "none" : String(value)]}
			onValueChange={(next) => {
				const [picked] = next;
				if (picked === undefined) return;
				onChange(picked === "none" ? undefined : Number(picked));
			}}
		>
			{none ? <ToggleGroupItem value="none">{none}</ToggleGroupItem> : null}
			{presets.map((minutes) => (
				<ToggleGroupItem key={minutes} value={String(minutes)}>
					{formatSpan(minutes * 60_000)}
				</ToggleGroupItem>
			))}
		</ToggleGroup>
	);
}

export function CodeBox({
	label,
	value,
	onChange,
	rows = 6,
	placeholder,
}: {
	label: string;
	value: string;
	onChange: ((value: string) => void) | undefined;
	rows?: number;
	placeholder?: string;
}) {
	return (
		<div className="flex flex-col gap-1">
			<span className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">
				{label}
			</span>
			<Textarea
				aria-label={label}
				value={value}
				readOnly={!onChange}
				placeholder={placeholder}
				rows={rows}
				onChange={(event) => onChange?.(event.target.value)}
				className="max-h-72 font-mono text-xs"
			/>
		</div>
	);
}

export function TextLine({
	label,
	value,
	onChange,
	placeholder,
	mono,
}: {
	label: string;
	value: string;
	onChange: ((value: string) => void) | undefined;
	placeholder?: string;
	mono?: boolean;
}) {
	return (
		<Input
			aria-label={label}
			value={value}
			readOnly={!onChange}
			placeholder={placeholder}
			onChange={(event) => onChange?.(event.target.value)}
			className={cn(mono && "font-mono text-xs")}
		/>
	);
}

export function ToggleRow({
	label,
	detail,
	checked,
	onChange,
}: {
	label: string;
	detail?: string;
	checked: boolean;
	onChange: ((checked: boolean) => void) | undefined;
}) {
	const id = useId();
	return (
		<Field orientation="horizontal">
			<FieldContent>
				<FieldLabel htmlFor={id}>{label}</FieldLabel>
				{detail ? <FieldDescription>{detail}</FieldDescription> : null}
			</FieldContent>
			<Switch
				id={id}
				checked={checked}
				disabled={!onChange}
				onCheckedChange={(next) => onChange?.(next)}
			/>
		</Field>
	);
}

export function Chips({
	label,
	values,
	onChange,
	placeholder,
	suggestions = [],
}: {
	label: string;
	values: readonly string[];
	onChange: ((values: string[]) => void) | undefined;
	placeholder: string;
	suggestions?: readonly string[];
}) {
	const [draft, setDraft] = useState("");
	const add = (name: string) => {
		const clean = name.trim();
		if (!clean || values.includes(clean) || !onChange) return;
		onChange([...values, clean]);
		setDraft("");
	};
	const open = suggestions.filter((name) => !values.includes(name));
	return (
		<div className="flex flex-col gap-2">
			{values.length > 0 ? (
				<div className="flex flex-wrap gap-1">
					{values.map((name) => (
						<Badge key={name} variant="secondary" className="gap-1 font-mono">
							{name}
							{onChange ? (
								<button
									type="button"
									aria-label={`Remove ${name}`}
									onClick={() => onChange(values.filter((v) => v !== name))}
								>
									<XIcon className="size-3" />
								</button>
							) : null}
						</Badge>
					))}
				</div>
			) : null}
			{onChange ? (
				<InputGroup>
					<InputGroupInput
						aria-label={label}
						value={draft}
						placeholder={placeholder}
						onChange={(event) => setDraft(event.target.value)}
						onKeyDown={(event) => {
							if (event.key === "Enter") {
								event.preventDefault();
								add(draft);
							}
						}}
					/>
					<InputGroupAddon align="inline-end">
						<InputGroupButton
							aria-label={`Add ${draft || label}`}
							size="icon-xs"
							onClick={() => add(draft)}
						>
							<PlusIcon />
						</InputGroupButton>
					</InputGroupAddon>
				</InputGroup>
			) : null}
			{onChange && open.length > 0 ? (
				<div className="flex flex-wrap gap-1">
					{open.slice(0, 8).map((name) => (
						<button
							key={name}
							type="button"
							onClick={() => add(name)}
							className="rounded-md border border-dashed px-1.5 py-0.5 font-mono text-xs text-muted-foreground hover:text-foreground"
						>
							+ {name}
						</button>
					))}
				</div>
			) : null}
		</div>
	);
}
