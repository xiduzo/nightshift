import { type HoldPreview, hourOf } from "@nightshift/client";
import {
	CLEANER_WAIT_CHOICES,
	DEFAULT_CLEANER_WAIT_MINUTES,
} from "@nightshift/flows";
import { Card } from "@nightshift/ui/components/card";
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
import { cn } from "@nightshift/ui/lib/utils";
import { LeafIcon } from "lucide-react";
import type { ReactNode } from "react";
import { dayWord } from "@/shared/format";
import { ForecastBars } from "./forecast-bars";
import { hourAt, pastSentence, pastTitle, usualLabel } from "./past-words";

const NAMES = new Intl.DisplayNames(["en"], { type: "region" });

export function countryName(code: string): string {
	return NAMES.of(code.toUpperCase()) ?? code.toUpperCase();
}

const WAIT_CHOICES = CLEANER_WAIT_CHOICES.map((minutes) => ({
	minutes: String(minutes),
	label: minutes === 60 ? "1 hour" : `${minutes / 60} hours`,
}));

export function CleanerHourCard({
	id,
	on,
	onOn,
	description,
	children,
}: {
	id: string;
	on: boolean;
	onOn: (on: boolean) => void;
	description: ReactNode;
	children?: ReactNode;
}) {
	return (
		<Card
			size="sm"
			className={cn(
				"px-4 shadow-none",
				on && "bg-status-finished/5 ring-status-finished/40",
			)}
		>
			<Field orientation="horizontal" className="items-start">
				<Switch
					id={`${id}-cleaner`}
					checked={on}
					className="mt-0.5"
					onCheckedChange={onOn}
				/>
				<FieldContent>
					<FieldLabel htmlFor={`${id}-cleaner`}>
						Wait for a cleaner hour
					</FieldLabel>
					<FieldDescription aria-live="polite">{description}</FieldDescription>
				</FieldContent>
			</Field>
			{on ? children : null}
		</Card>
	);
}

export function WaitAtMost({
	id,
	minutes,
	onChange,
}: {
	id: string;
	minutes: string;
	onChange: (minutes: string) => void;
}) {
	const known = WAIT_CHOICES.some((choice) => choice.minutes === minutes);
	return (
		<Field>
			<FieldLabel htmlFor={`${id}-wait`}>Wait at most</FieldLabel>
			<NativeSelect
				id={`${id}-wait`}
				value={minutes}
				className="w-full"
				onChange={(event) => onChange(event.target.value)}
			>
				{WAIT_CHOICES.map((choice) => (
					<NativeSelectOption key={choice.minutes} value={choice.minutes}>
						{choice.label}
					</NativeSelectOption>
				))}
				{known ? null : (
					<NativeSelectOption value={minutes}>
						{minutes} minutes
					</NativeSelectOption>
				)}
			</NativeSelect>
		</Field>
	);
}

export const WAIT_DEFAULT = String(DEFAULT_CLEANER_WAIT_MINUTES);

export function ForecastPanel({
	title,
	preview,
	children,
}: {
	title: string;
	preview: HoldPreview | null;
	children?: ReactNode;
}) {
	if (preview === null) return null;
	const at = preview.window.from;
	const sentence = pastSentence(preview);
	return (
		<div className="flex flex-col gap-3 rounded-lg bg-background/60 p-3 ring-1 ring-foreground/5">
			{preview.hours.length > 0 ? (
				<>
					<div className="flex flex-col gap-1.5">
						<span className="text-xs font-medium">
							{title}
							{preview.years ? ` · ${pastTitle(preview.years, at)}` : ""}
						</span>
						<Legend
							bars={
								preview.pick !== null ||
								preview.hours.some((hour) => hour.forecast)
							}
							usual={preview.years ? usualLabel(preview.years, at) : null}
						/>
					</div>
					<ForecastBars preview={preview} />
				</>
			) : null}
			{children}
			{sentence ? (
				<p className="text-xs text-muted-foreground">{sentence}</p>
			) : null}
		</div>
	);
}

function Legend({ bars, usual }: { bars: boolean; usual: string | null }) {
	const items = [
		...(bars
			? [
					{
						label: "Starts here",
						mark: "size-2 rounded-[2px] bg-status-finished",
					},
					{
						label: "Your window",
						mark: "size-2 rounded-[2px] bg-status-finished/40",
					},
					{
						label: "Outside",
						mark: "size-2 rounded-[2px] bg-muted-foreground/40",
					},
				]
			: []),
		...(usual
			? [
					{ label: usual, mark: "h-0.5 w-2.5 bg-foreground" },
					{
						label: "Usual range",
						mark: "size-2 rounded-[2px] bg-foreground/10",
					},
				]
			: []),
	];
	return (
		<ul className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
			{items.map((item) => (
				<li key={item.label} className="flex items-center gap-1">
					<span className={item.mark} aria-hidden="true" />
					{item.label}
				</li>
			))}
		</ul>
	);
}

export function ForecastLine({ children }: { children: ReactNode }) {
	return (
		<p className="flex items-start gap-1.5 text-xs text-status-finished">
			<LeafIcon className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
			<span>{children}</span>
		</p>
	);
}

type Pick = NonNullable<HoldPreview["pick"]>;

export function pickShare(pick: Pick): string {
	const share = `${Math.round(pick.share)}% sun and wind`;
	return pick.source === "usual" ? `usually ${share}` : `${share} forecast`;
}

export function pickMost(pick: Pick): string {
	return pick.source === "usual"
		? "usually has the most sun and wind"
		: "has the most sun and wind forecast";
}

export function shareAt(preview: HoldPreview, at: number): number | null {
	const share = hourAt(preview, at)?.forecast?.share;
	return share === undefined ? null : Math.round(share);
}

export function windowTitle(from: number, now: number): string {
	const word = dayWord(from, now);
	if (word === "today" && hourOf(from) >= 17) return "Tonight";
	return word.charAt(0).toUpperCase() + word.slice(1);
}
