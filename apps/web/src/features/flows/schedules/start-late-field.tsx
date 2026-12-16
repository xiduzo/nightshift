import {
	Field,
	FieldDescription,
	FieldLabel,
} from "@nightshift/ui/components/field";
import {
	NativeSelect,
	NativeSelectOption,
} from "@nightshift/ui/components/native-select";
import { LATE_CHOICES } from "./schedule-when";

export function StartLateField({
	id,
	late,
	onLate,
}: {
	id: string;
	late: string;
	onLate: (late: string) => void;
}) {
	return (
		<Field>
			<FieldLabel htmlFor={`${id}-late`}>Start late up to</FieldLabel>
			<NativeSelect
				id={`${id}-late`}
				value={late}
				className="w-full"
				onChange={(event) => onLate(event.target.value)}
			>
				{LATE_CHOICES.map((choice) => (
					<NativeSelectOption key={choice.minutes} value={choice.minutes}>
						{choice.label}
					</NativeSelectOption>
				))}
				{LATE_CHOICES.some((choice) => choice.minutes === late) ? null : (
					<NativeSelectOption value={late}>{late} minutes</NativeSelectOption>
				)}
			</NativeSelect>
			<FieldDescription>
				When Night Shift is off at the start time, the run starts once it is
				back within this time. Later, you get a notification instead.
			</FieldDescription>
		</Field>
	);
}
