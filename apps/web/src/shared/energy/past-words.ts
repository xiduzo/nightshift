import { type HoldPreview, hourOf, wall } from "@nightshift/client";
import { formatTime } from "@/shared/format";

type Hour = HoldPreview["hours"][number];
type Years = NonNullable<HoldPreview["years"]>;

const HOUR_MS = 3_600_000;
const NUMBERS = [
	"no",
	"one",
	"two",
	"three",
	"four",
	"five",
	"six",
	"seven",
	"eight",
	"nine",
	"ten",
];
const CLEAR_DIFFERENCE = 5;

const MONTHS = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
];

function month(at: number, style: "long" | "short"): string {
	const name = MONTHS[wall(at).month - 1] ?? "";
	return style === "long" ? name : name.slice(0, 3);
}

function part(at: number): string {
	const day = wall(at).day;
	return day <= 10 ? "early" : day <= 20 ? "mid" : "late";
}

function yearCount(years: Years): string {
	const count = years.last - years.first + 1;
	return NUMBERS[count] ?? String(count);
}

function times(at: number): string {
	const local = hourOf(at);
	return local < 6 || local >= 18 ? "nights" : "days";
}

const percent = (share: number) => `${Math.round(share)}%`;

export function pastTitle(years: Years, at: number): string {
	return `against ${yearCount(years)} past ${month(at, "long")}s`;
}

export function usualLabel(years: Years, at: number): string {
	return `Usual ${part(at)}-${month(at, "short")}, ${years.first}–${years.last}`;
}

export function hourAt(preview: HoldPreview, at: number): Hour | undefined {
	return preview.hours.find((hour) => hour.at <= at && at < hour.at + HOUR_MS);
}

function bestUsual(hours: readonly Hour[]): Hour | undefined {
	return hours.reduce<Hour | undefined>(
		(top, hour) =>
			hour.usual && (!top?.usual || hour.usual.usual > top.usual.usual)
				? hour
				: top,
		undefined,
	);
}

export function pastSentence(preview: HoldPreview): string | null {
	const years = preview.years;
	if (!years) return null;
	const at = preview.window.from;
	const hour = hourAt(preview, preview.pick?.at ?? at);
	const usual = hour?.usual;
	if (hour?.forecast && usual) {
		const difference = hour.forecast.share - usual.usual;
		const lead =
			difference >= CLEAR_DIFFERENCE
				? hour.forecast.wind >= hour.forecast.sun
					? "Windier than usual"
					: "Sunnier than usual"
				: difference <= -CLEAR_DIFFERENCE
					? "Less sun and wind than usual"
					: "About as usual";
		return `${lead} for ${part(at)}-${month(at, "long")}. At ${formatTime(preview.pick?.at ?? at)} the forecast is ${percent(hour.forecast.share)}. In the last ${yearCount(years)} years this hour was usually ${percent(usual.usual)}, and ${percent(usual.low)}–${percent(usual.high)} on most ${times(hour.at)}.`;
	}
	if (preview.pick && hour && usual) {
		return `No forecast yet for ${formatTime(hour.at)}. It comes about a day before. In the last ${yearCount(years)} years this hour was usually ${percent(usual.usual)}, and ${percent(usual.low)}–${percent(usual.high)} on most ${times(hour.at)}.`;
	}
	const best = bestUsual(
		preview.hours.filter(
			(each) =>
				each.at + HOUR_MS > preview.window.from &&
				each.at < preview.window.until,
		),
	);
	if (!best?.usual) return null;
	return `No forecast yet. It comes about a day before. In the last ${yearCount(years)} years, ${formatTime(best.at)} was usually the cleanest hour of this wait, at ${percent(best.usual.usual)} sun and wind.`;
}

export function startSentence(preview: HoldPreview): string | null {
	const years = preview.years;
	const start = hourAt(preview, preview.window.from);
	if (!years || !start?.usual) return null;
	const first = `In the last ${yearCount(years)} years, ${formatTime(start.at)} usually had ${percent(start.usual.usual)} sun and wind.`;
	const best = bestUsual(preview.hours);
	if (!best?.usual || best.usual.usual - start.usual.usual < CLEAR_DIFFERENCE)
		return first;
	return `${first} ${formatTime(best.at)} usually had ${percent(best.usual.usual)}.`;
}
