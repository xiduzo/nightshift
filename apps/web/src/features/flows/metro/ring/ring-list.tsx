import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
	CommandShortcut,
} from "@nightshift/ui/components/command";
import { useEffect, useRef } from "react";
import {
	type RingChoice,
	type RingSlot,
	slotLabel,
	slotOf,
} from "./ring-model";

export function KitList({
	slot,
	kits,
	onPick,
}: {
	slot: RingSlot;
	kits: readonly RingChoice[];
	onPick: (choice: RingChoice) => void;
}) {
	const input = useFocused();
	const family = slotLabel(slot);
	return (
		<Command className="w-72 rounded-lg border shadow-md">
			<CommandInput ref={input} placeholder={`Search ${family} kits`} />
			<CommandList>
				<CommandEmpty>No kit found.</CommandEmpty>
				<CommandGroup heading={`${family} kits`}>
					{kits.map((kit) => (
						<ChoiceItem key={kit.key} choice={kit} onPick={onPick} />
					))}
				</CommandGroup>
			</CommandList>
		</Command>
	);
}

export function SearchList({
	choices,
	query,
	onQuery,
	onPick,
}: {
	choices: readonly RingChoice[];
	query: string;
	onQuery: (query: string) => void;
	onPick: (choice: RingChoice) => void;
}) {
	const input = useFocused();
	return (
		<Command className="w-80 rounded-lg border shadow-md">
			<CommandInput
				ref={input}
				value={query}
				onValueChange={onQuery}
				placeholder="Search nodes and kits"
			/>
			<CommandList>
				<CommandEmpty>No node or kit found.</CommandEmpty>
				{choices.map((choice) => (
					<ChoiceItem
						key={choice.key}
						choice={choice}
						onPick={onPick}
						hint={`${slotLabel(slotOf(choice))}${choice.kit ? " kit" : ""}`}
					/>
				))}
			</CommandList>
		</Command>
	);
}

function ChoiceItem({
	choice,
	hint,
	onPick,
}: {
	choice: RingChoice;
	hint?: string;
	onPick: (choice: RingChoice) => void;
}) {
	const Icon = choice.icon;
	return (
		<CommandItem
			value={`${choice.label} ${choice.key}`}
			onSelect={() => onPick(choice)}
		>
			<Icon aria-hidden="true" />
			{choice.label}
			{hint ? <CommandShortcut>{hint}</CommandShortcut> : null}
		</CommandItem>
	);
}

function useFocused() {
	const input = useRef<HTMLInputElement>(null);
	useEffect(() => {
		input.current?.focus();
	}, []);
	return input;
}
