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

const DEFAULT_WAIT = "360";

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
	from = "its time",
	hint,
}: {
	id: string;
	minutes: string;
	onChange: (minutes: string) => void;
	from?: "its time" | "now";
	hint?: string;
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
				<FieldDescription aria-live="polite">
					{hint ??
						(on
							? `Starts in the hour with the most sun and wind forecast, up to ${label?.label ?? `${minutes} minutes`} from ${from}. Without a forecast, it starts ${from === "now" ? "now" : "at its time"}.`
							: from === "now"
								? "Starts now."
								: "Starts at its time.")}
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
