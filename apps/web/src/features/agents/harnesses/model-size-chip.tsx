import {
	figureOfModel,
	MODEL_SIZES,
	type ModelFigure,
	type ModelSize,
} from "@nightshift/flows";
import { Badge } from "@nightshift/ui/components/badge";
import { Button } from "@nightshift/ui/components/button";
import {
	Field,
	FieldDescription,
	FieldLabel,
	FieldLegend,
	FieldSet,
} from "@nightshift/ui/components/field";
import { Input } from "@nightshift/ui/components/input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@nightshift/ui/components/popover";
import {
	RadioGroup,
	RadioGroupItem,
} from "@nightshift/ui/components/radio-group";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import type { SettingsView } from "@/shared/api";
import { toastFailure } from "@/shared/failure";
import { settingsMutations, settingsQueries } from "../queries";

export const MODEL_SIZE_LABELS: Record<ModelSize, string> = {
	large: "Large",
	mid: "Mid-size",
	small: "Small",
};

const BY_NAME = "by-name";
const OWN = "own";
const MAX_FIGURE = 100;

function validFigure(text: string): number | null {
	const value = Number(text);
	return text.trim() !== "" &&
		Number.isFinite(value) &&
		value > 0 &&
		value <= MAX_FIGURE
		? value
		: null;
}

export function ModelSizeChip({
	model,
	known,
	settings,
}: {
	model: string;
	known: boolean;
	settings: SettingsView | undefined;
}) {
	const id = useId();
	const queryClient = useQueryClient();
	const sizes = settings?.values.modelSizes ?? {};
	const picked = figureOfModel(model, sizes);
	const own = typeof picked?.figure === "number" ? picked.figure : null;
	const size = typeof picked?.figure === "string" ? picked.figure : null;
	const yours = picked?.yours ?? false;
	const byName = figureOfModel(model)?.figure;
	const [choice, setChoice] = useState<string>(
		own !== null ? OWN : yours && size ? size : BY_NAME,
	);
	const [text, setText] = useState(own === null ? "" : String(own));
	const figure = validFigure(text);
	const save = useMutation(
		settingsMutations.save({
			onSuccess: (view) =>
				queryClient.setQueryData(settingsQueries.get().queryKey, view),
			onError: toastFailure("Not saved"),
		}),
	);
	const keep = (value: ModelFigure | null) => {
		const { [model]: _old, ...rest } = sizes;
		save.mutate({
			modelSizes: value === null ? rest : { ...rest, [model]: value },
		});
	};
	const pick = (value: string) => {
		setChoice(value);
		if (value === OWN) return;
		keep(value === BY_NAME ? null : (value as ModelSize));
	};
	const label =
		own !== null
			? `${own} Wh`
			: size === null
				? "no size"
				: MODEL_SIZE_LABELS[size];
	return (
		<Popover>
			<PopoverTrigger
				disabled={!settings || save.isPending}
				render={
					<Badge
						render={<button type="button" />}
						variant={known ? "outline" : "secondary"}
						className="cursor-pointer gap-1.5 font-mono"
					/>
				}
			>
				{model}
				<span
					className={
						size === null && own === null
							? "font-sans text-status-waiting"
							: "font-sans text-muted-foreground"
					}
				>
					{label}
					{yours ? " · yours" : ""}
				</span>
			</PopoverTrigger>
			<PopoverContent align="start" className="w-72">
				<FieldSet className="gap-3">
					<FieldLegend variant="label">Energy estimate of {model}</FieldLegend>
					<RadioGroup
						value={choice}
						onValueChange={(value) => pick(value as string)}
						disabled={save.isPending}
						className="gap-2"
					>
						<Field orientation="horizontal">
							<RadioGroupItem value={BY_NAME} id={`${id}-${BY_NAME}`} />
							<FieldLabel htmlFor={`${id}-${BY_NAME}`} className="font-normal">
								{typeof byName !== "string"
									? "By its name: no size"
									: `By its name: ${MODEL_SIZE_LABELS[byName]}`}
							</FieldLabel>
						</Field>
						{MODEL_SIZES.map((value) => (
							<Field key={value} orientation="horizontal">
								<RadioGroupItem value={value} id={`${id}-${value}`} />
								<FieldLabel htmlFor={`${id}-${value}`} className="font-normal">
									{MODEL_SIZE_LABELS[value]}
								</FieldLabel>
							</Field>
						))}
						<Field orientation="horizontal">
							<RadioGroupItem value={OWN} id={`${id}-${OWN}`} />
							<FieldLabel htmlFor={`${id}-${OWN}`} className="font-normal">
								Own figure
							</FieldLabel>
						</Field>
					</RadioGroup>
					{choice === OWN ? (
						<Field>
							<FieldLabel htmlFor={`${id}-figure`}>
								Wh per 1,000 output tokens
							</FieldLabel>
							<div className="flex gap-2">
								<Input
									id={`${id}-figure`}
									inputMode="decimal"
									placeholder="0.8"
									value={text}
									aria-invalid={(text !== "" && figure === null) || undefined}
									className="font-mono tabular-nums"
									onChange={(event) => setText(event.target.value)}
								/>
								<Button
									size="sm"
									disabled={figure === null || figure === own || save.isPending}
									onClick={() => figure !== null && keep(figure)}
								>
									Save
								</Button>
							</div>
							<FieldDescription>
								Use a figure from the provider or from your own measurement.
								More than 0, at most {MAX_FIGURE}.
							</FieldDescription>
						</Field>
					) : null}
				</FieldSet>
			</PopoverContent>
		</Popover>
	);
}
