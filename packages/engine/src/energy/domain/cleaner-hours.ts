import { dayKey, HOUR_MS } from "@nightshift/time";
import {
	type ForecastHour,
	gridCountrySchema,
	type HourFact,
	type ShareSource,
} from "../../contract";

export type GridPoint = { at: number; sun: number; wind: number };

type GridHour = GridPoint & { share: number };

export type Place = { country: string | null; timeZone: string };

export type PickHour = { at: number; share: number; source: ShareSource };

export type StartPick = PickHour & { now: boolean };

export const CLEANER_HOURS_A_DAY = 8;
export const KNOWN_HOURS_A_DAY = 12;

function hoursOf(points: readonly GridPoint[]): GridHour[] {
	const sums = new Map<number, { sun: number; wind: number; count: number }>();
	for (const point of points) {
		const hour = Math.floor(point.at / HOUR_MS) * HOUR_MS;
		const sum = sums.get(hour) ?? { sun: 0, wind: 0, count: 0 };
		sum.sun += point.sun;
		sum.wind += point.wind;
		sum.count += 1;
		sums.set(hour, sum);
	}
	return [...sums]
		.map(([at, sum]) => {
			const sun = sum.sun / sum.count;
			const wind = sum.wind / sum.count;
			return { at, sun, wind, share: sun + wind };
		})
		.sort((a, b) => a.at - b.at);
}

export function cleanerHours(
	points: readonly GridPoint[],
	timeZone: string,
): ForecastHour[] {
	const days = new Map<string, GridHour[]>();
	for (const hour of hoursOf(points)) {
		const key = dayKey(hour.at, timeZone);
		days.set(key, [...(days.get(key) ?? []), hour]);
	}
	const known: ForecastHour[] = [];
	for (const hours of days.values()) {
		if (hours.length < KNOWN_HOURS_A_DAY) continue;
		const shares = hours.map((hour) => hour.share).sort((a, b) => b - a);
		const bar = shares[CLEANER_HOURS_A_DAY - 1] ?? Number.NEGATIVE_INFINITY;
		for (const hour of hours) {
			known.push({ ...hour, cleaner: hour.share >= bar });
		}
	}
	return known.sort((a, b) => a.at - b.at);
}

export function factAt(
	hours: readonly ForecastHour[],
	at: number,
): Omit<HourFact, "country"> | null {
	const hour = hours.find((each) => each.at <= at && at < each.at + HOUR_MS);
	return hour ? { share: hour.share, cleaner: hour.cleaner } : null;
}

export function hourSlots(from: number, until: number): number[] {
	const slots: number[] = [];
	for (
		let at = Math.floor(from / HOUR_MS) * HOUR_MS;
		at <= until;
		at += HOUR_MS
	) {
		slots.push(at);
	}
	return slots;
}

export function pickStart(
	hours: readonly PickHour[],
	from: number,
	until: number,
): StartPick | null {
	let best: PickHour | null = null;
	for (const hour of hours) {
		if (hour.at + HOUR_MS <= from || hour.at > until) continue;
		if (!best || hour.share > best.share) best = hour;
	}
	if (!best) return null;
	const at = Math.max(best.at, from);
	return { at, share: best.share, source: best.source, now: at === from };
}

export async function forecastHours(
	place: Place,
	points: (country: string) => Promise<GridPoint[] | null>,
): Promise<{ country: string; hours: ForecastHour[] } | null> {
	const { country, timeZone } = place;
	if (!country || !gridCountrySchema.safeParse(country).success) return null;
	const found = await points(country);
	return found ? { country, hours: cleanerHours(found, timeZone) } : null;
}
