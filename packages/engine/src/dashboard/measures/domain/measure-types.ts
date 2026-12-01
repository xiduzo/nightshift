export const DAY_RANGES = [7, 30, 90] as const;
export type DayRange = (typeof DAY_RANGES)[number];

export const OVERVIEW_ROWS = 5;

export type Spread = {
	min: number;
	q1: number;
	median: number;
	q3: number;
	max: number;
	count: number;
};

export type TopRows<T> = { rows: T[]; count: number };
