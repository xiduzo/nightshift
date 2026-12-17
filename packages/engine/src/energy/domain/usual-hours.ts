import { atWall, DAY_MS, hourOf, wall } from "@nightshift/time";
import type { PastYears, UsualShare } from "../../contract";
import type { GridPoint, Place } from "./cleaner-hours";

export const PAST_YEARS = 10;
const HALF_MONTH = 15;
const LOW = 0.1;
const HIGH = 0.9;

export type PastWindow = { year: number; from: number; until: number };

export function pastWindows(at: number, timeZone: string): PastWindow[] {
	const today = wall(at, timeZone);
	const firstHalf = today.day <= HALF_MONTH;
	return Array.from({ length: PAST_YEARS }, (_, index) => {
		const year = today.year - PAST_YEARS + index;
		const from = atWall(
			{ year, month: today.month, day: firstHalf ? 1 : HALF_MONTH + 1 },
			timeZone,
		);
		const until = firstHalf
			? atWall({ year, month: today.month, day: HALF_MONTH + 1 }, timeZone)
			: atWall({ year, month: today.month + 1, day: 1 }, timeZone);
		return { year, from: from - DAY_MS, until: until + DAY_MS };
	});
}

function share(sorted: readonly number[], part: number): number {
	return sorted[Math.round(part * (sorted.length - 1))] ?? 0;
}

export function usualByHour(
	points: readonly GridPoint[],
	timeZone: string,
): (UsualShare | null)[] {
	const byHour = Array.from({ length: 24 }, () => [] as number[]);
	for (const point of points) {
		byHour[hourOf(point.at, timeZone)]?.push(point.sun + point.wind);
	}
	return byHour.map((shares) => {
		if (shares.length === 0) return null;
		const sorted = [...shares].sort((a, b) => a - b);
		return {
			usual: share(sorted, 0.5),
			low: share(sorted, LOW),
			high: share(sorted, HIGH),
		};
	});
}

export function pastYearsOf(years: readonly number[]): PastYears | null {
	if (years.length === 0) return null;
	return { first: Math.min(...years), last: Math.max(...years) };
}

export type UsualHours = {
	years: PastYears;
	usual: (UsualShare | null)[];
};

export async function usualHoursAt(
	place: Place,
	at: readonly number[],
	points: (
		country: string,
		from: number,
		until: number,
	) => Promise<GridPoint[] | null>,
): Promise<UsualHours | null> {
	const { country, timeZone } = place;
	const first = at[0];
	if (!country || first === undefined) return null;
	const found = await Promise.all(
		pastWindows(first, timeZone).map(async (window) => ({
			year: window.year,
			points: (await points(country, window.from, window.until)) ?? [],
		})),
	);
	const known = found.filter((each) => each.points.length > 0);
	const years = pastYearsOf(known.map((each) => each.year));
	if (!years) return null;
	const byHour = usualByHour(
		known.flatMap((each) => each.points),
		timeZone,
	);
	return {
		years,
		usual: at.map((each) => byHour[hourOf(each, timeZone)] ?? null),
	};
}
