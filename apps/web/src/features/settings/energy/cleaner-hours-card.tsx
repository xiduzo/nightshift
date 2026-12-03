import {
	Alert,
	AlertDescription,
	AlertTitle,
} from "@nightshift/ui/components/alert";
import { Button } from "@nightshift/ui/components/button";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@nightshift/ui/components/select";
import { InfoIcon, MapPinIcon } from "lucide-react";
import { useId } from "react";
import type { SettingsView } from "@/shared/api";
import { PageSection, SettingRow, SettingRows } from "@/shared/page";
import { SwitchSetting, useToggleSetting } from "../form";

const NAMES = new Intl.DisplayNames(["en"], { type: "region" });

function countryName(code: string): string {
	return NAMES.of(code.toUpperCase()) ?? code.toUpperCase();
}

export function CleanerHoursCard({ data }: { data: SettingsView }) {
	const id = useId();
	const save = useToggleSetting("Cleaner hours");
	const country = data.values.gridCountry;
	const { guess, timeZone, countries } = data.grid;
	const options = [...countries]
		.map((code) => ({ value: code, label: countryName(code) }))
		.sort((a, b) => a.label.localeCompare(b.label));
	const pick = (code: string) => save.mutate({ gridCountry: code });

	return (
		<PageSection
			title="Where this computer is"
			description="The forecast is for the grid of a whole country. It says nothing about your own power contract."
		>
			<div className="flex flex-col gap-3">
				{country === null ? (
					<Alert>
						<MapPinIcon />
						<AlertTitle>
							{guess
								? `This computer seems to be in ${countryName(guess)}.`
								: "Night Shift does not know where this computer is."}
						</AlertTitle>
						<AlertDescription>
							{guess
								? "Confirm it to see cleaner hours and to let runs wait for one."
								: `Its time zone is ${timeZone}. Choose its country to use cleaner hours.`}
						</AlertDescription>
						{guess ? (
							<div className="col-start-2 mt-2">
								<Button
									size="sm"
									disabled={save.isPending}
									onClick={() => pick(guess)}
								>
									Use {countryName(guess)}
								</Button>
							</div>
						) : null}
					</Alert>
				) : null}
				<SettingRows>
					<SettingRow
						label="Country"
						htmlFor={id}
						description="Night Shift guesses it from the time zone. Change it when the guess is wrong."
					>
						<Select
							items={options}
							value={country}
							onValueChange={(value) => {
								if (typeof value === "string") pick(value);
							}}
						>
							<SelectTrigger id={id} className="w-full">
								<SelectValue placeholder="Choose a country" />
							</SelectTrigger>
							<SelectContent>
								<SelectGroup>
									{options.map((option) => (
										<SelectItem key={option.value} value={option.value}>
											{option.label}
										</SelectItem>
									))}
								</SelectGroup>
							</SelectContent>
						</Select>
					</SettingRow>
					<SwitchSetting
						label="New schedules wait for a cleaner hour"
						description="Turns on “Wait for a cleaner hour” in each new schedule, up to 6 hours. You can still turn it off per schedule."
						checked={data.values.cleanerWaitNewSchedules}
						disabled={save.isPending}
						onCheckedChange={(on) =>
							save.mutate({ cleanerWaitNewSchedules: on })
						}
					/>
				</SettingRows>
				<p className="flex items-center gap-1.5 text-xs text-muted-foreground">
					<InfoIcon className="size-3" />
					Grid data: Energy-Charts by Fraunhofer ISE, CC BY 4.0.
				</p>
			</div>
		</PageSection>
	);
}
