import { DAY_MS, dayStart } from "@nightshift/time";

export { DAY_MS, lastDays, wall } from "@nightshift/time";

const LONGEST_DAY_MS = DAY_MS + DAY_MS / 24;

type KnownDay = { from: number; to: number };

export function dayStartsIn(timeZone: string): (at: number) => number {
	const known = new Map<number, KnownDay[]>();
	const keep = (day: KnownDay) => {
		const last = Math.floor((day.to - 1) / DAY_MS);
		for (let key = Math.floor(day.from / DAY_MS); key <= last; key++) {
			const days = known.get(key);
			if (days) days.push(day);
			else known.set(key, [day]);
		}
	};
	return (at) => {
		const hit = known
			.get(Math.floor(at / DAY_MS))
			?.find((day) => at >= day.from && at < day.to);
		if (hit) return hit.from;
		const from = dayStart(at, timeZone);
		const to = dayStart(from + LONGEST_DAY_MS, timeZone);
		if (to > at && dayStart(to - 1, timeZone) === from) keep({ from, to });
		return from;
	};
}

export type DayStarts = (timeZone: string) => (at: number) => number;

export const KEPT_ZONES = 8;

export function keptDayStarts(size = KEPT_ZONES): DayStarts {
	const zones = new Map<string, (at: number) => number>();
	return (timeZone) => {
		const kept = zones.get(timeZone);
		if (kept) {
			zones.delete(timeZone);
			zones.set(timeZone, kept);
			return kept;
		}
		const dayOf = dayStartsIn(timeZone);
		zones.set(timeZone, dayOf);
		const [oldest] = zones.keys();
		if (zones.size > size && oldest !== undefined) zones.delete(oldest);
		return dayOf;
	};
}
