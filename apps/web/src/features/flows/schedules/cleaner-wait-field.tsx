import type { Schedule } from "@nightshift/flows";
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
import { useState } from "react";

const DEFAULT_WAIT = "360";

export function useCleanerWait(
	schedule: Pick<Schedule, "cleanerWaitMinutes"> | null,
) {
	return useState(schedule?.cleanerWaitMinutes?.toString() ?? "");
}

const WAIT_CHOICES: readonly { minutes: string; label: string }[] = [
	{ minutes: "60", label: "1 hour" },
	{ minutes: "180", label: "3 hours" },
	{ minutes: "360", label: "6 hours" },
	{ minutes: "720", label: "12 hours" },
];

export function CleanerWaitField({
	id,
	minutes,
	onChange,
}: {
	id: string;
	minutes: string;
	onChange: (minutes: string) => void;
}) {
	const on = minutes !== "";
	const label = WAIT_CHOICES.find((choice) => choice.minutes === minutes);
	return (
		<Field orientation="horizontal" className="items-start">
			<Switch
				id={`${id}-cleaner`}
				checked={on}
				className="mt-0.5"
				onCheckedChange={(checked) => onChange(checked ? DEFAULT_WAIT : "")}
			/>
			<FieldContent>
				<FieldLabel htmlFor={`${id}-cleaner`}>
					Wait for a cleaner hour
				</FieldLabel>
				<FieldDescription>
					{on
						? `Starts in the hour with the most sun and wind forecast, up to ${label?.label ?? `${minutes} minutes`} after its time. Without a forecast, it starts at its time.`
						: "Starts at its time."}
				</FieldDescription>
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
