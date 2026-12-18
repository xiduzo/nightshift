import { Button } from "@nightshift/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@nightshift/ui/components/dialog";
import {
	DropdownMenuItem,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
} from "@nightshift/ui/components/dropdown-menu";
import { Field, FieldLabel } from "@nightshift/ui/components/field";
import { useId, useState } from "react";
import {
	type HarnessName,
	ModelCombobox,
	useHarnessModels,
} from "@/features/agents";
import {
	type Energy,
	energyWords,
	GradeTile,
	useEnergyOf,
} from "./energy-grade";

export function HarnessModels({
	harness,
	current,
	onPick,
	onOther,
}: {
	harness: HarnessName;
	current: string | null;
	onPick: (model: string) => void;
	onOther: () => void;
}) {
	const { models } = useHarnessModels(harness);
	const energyOf = useEnergyOf();
	const list =
		current && !models.includes(current) ? [current, ...models] : models;
	return (
		<>
			<DropdownMenuRadioGroup value={current ?? ""} onValueChange={onPick}>
				{list.map((model) => (
					<DropdownMenuRadioItem key={model} value={model} closeOnClick>
						<ModelRow model={model} energy={energyOf(model)} />
					</DropdownMenuRadioItem>
				))}
			</DropdownMenuRadioGroup>
			<DropdownMenuSeparator />
			<DropdownMenuItem onClick={onOther}>Other model…</DropdownMenuItem>
		</>
	);
}

export function OtherModelDialog({
	harness,
	label,
	initial,
	onClose,
	onPick,
}: {
	harness: HarnessName;
	label: string;
	initial: string;
	onClose: () => void;
	onPick: (model: string) => void;
}) {
	const id = useId();
	const [model, setModel] = useState(initial);
	return (
		<Dialog open onOpenChange={(open) => (open ? null : onClose())}>
			<DialogContent className="sm:max-w-sm">
				<form
					className="flex flex-col gap-4"
					onSubmit={(event) => {
						event.preventDefault();
						if (model.trim()) onPick(model.trim());
					}}
				>
					<DialogHeader>
						<DialogTitle>Use another model</DialogTitle>
						<DialogDescription>
							Type the name of a model {label} supports. It does not need to be
							in the list.
						</DialogDescription>
					</DialogHeader>
					<Field>
						<FieldLabel htmlFor={id}>Model</FieldLabel>
						<ModelCombobox
							id={id}
							harness={harness}
							value={model}
							onChange={setModel}
						/>
					</Field>
					<DialogFooter>
						<Button type="button" variant="outline" onClick={onClose}>
							Cancel
						</Button>
						<Button type="submit" disabled={model.trim() === ""}>
							Use this model
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

function ModelRow({ model, energy }: { model: string; energy: Energy | null }) {
	return (
		<>
			{energy ? (
				<GradeTile grade={energy.grade} />
			) : (
				<span className="size-4" />
			)}
			<span className="flex min-w-0 flex-col">
				<span className="truncate">{model}</span>
				{energy ? (
					<span className="text-xs text-muted-foreground">
						{energyWords(energy)}
					</span>
				) : null}
			</span>
		</>
	);
}
