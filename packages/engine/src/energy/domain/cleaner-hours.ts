import { dayKey, HOUR_MS } from "@nightshift/time";
import { gridCountrySchema, type HourFact } from "../../contract";

export type GridPoint = { at: number; share: number };

export type GridHour = { at: number; share: number; cleaner: boolean };

export type Place = { country: string | null; timeZone: string };

export type StartPick = Omit<HourFact, "country"> & {
	at: number;
	now: boolean;
};

export const CLEANER_HOURS_A_DAY = 8;
export const KNOWN_HOURS_A_DAY = 12;

function hoursOf(points: readonly GridPoint[]): GridPoint[] {
	const sums = new Map<number, { total: number; count: number }>();
	for (const point of points) {
		const hour = Math.floor(point.at / HOUR_MS) * HOUR_MS;
		const sum = sums.get(hour) ?? { total: 0, count: 0 };
		sum.total += point.share;
		sum.count += 1;
		sums.set(hour, sum);
	}
	return [...sums]
		.map(([at, sum]) => ({ at, share: sum.total / sum.count }))
		.sort((a, b) => a.at - b.at);
}

export function cleanerHours(
	points: readonly GridPoint[],
	timeZone: string,
): GridHour[] {
	const days = new Map<string, GridPoint[]>();
	for (const hour of hoursOf(points)) {
		const key = dayKey(hour.at, timeZone);
		days.set(key, [...(days.get(key) ?? []), hour]);
	}
	const known: GridHour[] = [];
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
	hours: readonly GridHour[],
	at: number,
): Omit<HourFact, "country"> | null {
	const hour = hours.find((each) => each.at <= at && at < each.at + HOUR_MS);
	return hour ? { share: hour.share, cleaner: hour.cleaner } : null;
}

export function pickStart(
	hours: readonly GridHour[],
	from: number,
	until: number,
): StartPick | null {
	let best: GridHour | null = null;
	for (const hour of hours) {
		if (hour.at + HOUR_MS <= from || hour.at > until) continue;
		if (!best || hour.share > best.share) best = hour;
	}
	if (!best) return null;
	const at = Math.max(best.at, from);
	return { at, share: best.share, cleaner: best.cleaner, now: at === from };
}

export async function forecastHours(
	place: Place,
	points: (country: string) => Promise<GridPoint[] | null>,
): Promise<{ country: string; hours: GridHour[] } | null> {
	const { country, timeZone } = place;
	if (!country || !gridCountrySchema.safeParse(country).success) return null;
	const found = await points(country);
	return found ? { country, hours: cleanerHours(found, timeZone) } : null;
}
