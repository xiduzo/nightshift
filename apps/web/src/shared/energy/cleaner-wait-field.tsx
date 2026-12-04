import {
	CLEANER_WAIT_CHOICES,
	DEFAULT_CLEANER_WAIT_MINUTES,
} from "@nightshift/flows";
import {
	Field,
	FieldContent,
	FieldDescription,
	FieldLabel,
} from "@nightshift/ui/components/field";
import {
	NativeSelect,
	NativeSelectOption,
} from "@nightshift/ui/components/native-select";
import { Switch } from "@nightshift/ui/components/switch";
import type { ReactNode } from "react";

const AFTER = {
	"its time": "its time",
	"its webhook": "its webhook arrives",
	now: "now",
} as const;

const NO_WAIT = {
	"its time": "at its time",
	"its webhook": "when its webhook arrives",
	now: "now",
} as const;

const WAIT_CHOICES = CLEANER_WAIT_CHOICES.map((minutes) => ({
	minutes: String(minutes),
	label: minutes === 60 ? "1 hour" : `${minutes / 60} hours`,
}));

export function CleanerWaitField({
	id,
	minutes,
	onChange,
	from = "its time",
	hint,
	forecast,
}: {
	id: string;
	minutes: string;
	onChange: (minutes: string) => void;
	from?: "its time" | "its webhook" | "now";
	hint?: string;
	forecast?: ReactNode;
}) {
	const on = minutes !== "";
	const label = WAIT_CHOICES.find((choice) => choice.minutes === minutes);
	return (
		<Field orientation="horizontal" className="items-start">
			<Switch
				id={`${id}-cleaner`}
				checked={on}
				className="mt-0.5"
				onCheckedChange={(checked) =>
					onChange(checked ? String(DEFAULT_CLEANER_WAIT_MINUTES) : "")
				}
			/>
			<FieldContent>
				<FieldLabel htmlFor={`${id}-cleaner`}>
					Wait for a cleaner hour
				</FieldLabel>
				<FieldDescription aria-live="polite">
					{hint ??
						(on
							? `Starts in the hour with the most sun and wind forecast, up to ${label?.label ?? `${minutes} minutes`} after ${AFTER[from]}. Without a forecast, it starts ${NO_WAIT[from]}.`
							: `Starts ${NO_WAIT[from]}.`)}
				</FieldDescription>
				{on ? forecast : null}
			</FieldContent>
			<NativeSelect
				value={minutes}
				disabled={!on}
				aria-label="Wait up to"
				className="w-32 shrink-0"
				onChange={(event) => onChange(event.target.value)}
			>
				{on ? null : <NativeSelectOption value="">Off</NativeSelectOption>}
				{WAIT_CHOICES.map((choice) => (
					<NativeSelectOption key={choice.minutes} value={choice.minutes}>
						{choice.label}
					</NativeSelectOption>
				))}
				{!on || label ? null : (
					<NativeSelectOption value={minutes}>
						{minutes} minutes
					</NativeSelectOption>
				)}
			</NativeSelect>
		</Field>
	);
}
