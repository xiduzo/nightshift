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

type UsualTable = {
	years: PastYears | null;
	byHour: (UsualShare | null)[];
};

export const KEPT_USUAL_TABLES = 8;

export type UsualTables = Map<string, UsualTable>;

export const usualTables = (): UsualTables => new Map();

type PastPoints = (
	country: string,
	from: number,
	until: number,
) => Promise<GridPoint[] | null>;

async function usualTable(
	country: string,
	timeZone: string,
	at: number,
	points: PastPoints,
	tables: UsualTables,
): Promise<UsualTable> {
	const windows = pastWindows(at, timeZone);
	const key = [
		country,
		timeZone,
		...windows.map((window) => `${window.from}-${window.until}`),
	].join(" ");
	const kept = tables.get(key);
	if (kept) return kept;
	const found = await Promise.all(
		windows.map(async (window) => ({
			year: window.year,
			points: await points(country, window.from, window.until),
		})),
	);
	const known = found.flatMap((each) =>
		each.points && each.points.length > 0
			? [{ year: each.year, points: each.points }]
			: [],
	);
	const years = pastYearsOf(known.map((each) => each.year));
	const table = {
		years,
		byHour: years
			? usualByHour(
					known.flatMap((each) => each.points),
					timeZone,
				)
			: [],
	};
	if (found.every((each) => each.points !== null)) {
		if (tables.size >= KEPT_USUAL_TABLES) {
			const [oldest] = tables.keys();
			if (oldest !== undefined) tables.delete(oldest);
		}
		tables.set(key, table);
	}
	return table;
}

export async function usualHoursAt(
	place: Place,
	at: readonly number[],
	points: PastPoints,
	tables: UsualTables,
): Promise<UsualHours | null> {
	const { country, timeZone } = place;
	const first = at[0];
	if (!country || first === undefined) return null;
	const { years, byHour } = await usualTable(
		country,
		timeZone,
		first,
		points,
		tables,
	);
	if (!years) return null;
	return {
		years,
		usual: at.map((each) => byHour[hourOf(each, timeZone)] ?? null),
	};
}
