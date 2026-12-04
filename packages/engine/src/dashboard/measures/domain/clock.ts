import { DAY_MS, dayStart } from "@nightshift/time";

export { DAY_MS, isTimeZone, lastDays, wall } from "@nightshift/time";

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
