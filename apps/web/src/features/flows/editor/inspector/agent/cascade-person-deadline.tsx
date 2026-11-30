import type { CascadeNode, PersonTier } from "@nightshift/flows";
import {
	NativeSelect,
	NativeSelectOption,
} from "@nightshift/ui/components/native-select";
import { Field, NumberField } from "../form";

const RETRY_CHOICES = [
	{ name: "try-again", label: "Try again" },
	{ name: "stop", label: "Stop" },
] as const;

const ASK_CHOICES = [
	{ name: "accept", label: "Take the best answer" },
	{ name: "fail", label: "Fail the step" },
] as const;

export function PersonDeadline<N extends CascadeNode>({
	id,
	node,
	tier,
	onChange,
}: {
	id: string;
	node: N;
	tier: PersonTier;
	onChange: (deadline: PersonTier["deadline"]) => void;
}) {
	const choices =
		node.type === "decision"
			? node.options.map((option) => ({
					name: option.name,
					label: option.name,
				}))
			: node.type === "value"
				? ASK_CHOICES
				: RETRY_CHOICES;
	const deadline = tier.deadline;
	return (
		<div className="grid grid-cols-2 gap-3">
			<NumberField
				id={`${id}-minutes`}
				label="Choose after (min)"
				optional
				hint="When you do not answer in time, Night Shift chooses for you."
				value={deadline?.minutes}
				placeholder="None"
				onChange={(minutes) =>
					onChange(
						minutes === undefined
							? undefined
							: {
									minutes,
									choose: deadline?.choose ?? choices[0]?.name ?? "stop",
								},
					)
				}
			/>
			<Field id={`${id}-choose`} label="Then choose">
				<NativeSelect
					id={`${id}-choose`}
					value={deadline?.choose ?? ""}
					disabled={deadline === undefined}
					onChange={(event) =>
						deadline && onChange({ ...deadline, choose: event.target.value })
					}
				>
					{deadline === undefined ? (
						<NativeSelectOption value="">Set a time first</NativeSelectOption>
					) : null}
					{choices.map((choice) => (
						<NativeSelectOption key={choice.name} value={choice.name}>
							{choice.label}
						</NativeSelectOption>
					))}
				</NativeSelect>
			</Field>
		</div>
	);
}
