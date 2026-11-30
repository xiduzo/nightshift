import { Cron } from "croner";

import type { Instant } from "./clock";
import { asDate, instant } from "./clock";

function cronOf(cron: string, timeZone?: string): Cron {
	return new Cron(cron.trim(), {
		mode: "5-part",
		...(timeZone ? { timezone: timeZone } : {}),
	});
}

export function nextCronTimes(
	cron: string,
	after: Instant,
	count = 1,
	timeZone?: string,
): Instant[] {
	try {
		return cronOf(cron, timeZone)
			.nextRuns(count, asDate(after))
			.map((date) => instant(date));
	} catch {
		return [];
	}
}

export function latestCronTime(
	cron: string,
	at: Instant,
	timeZone?: string,
): Instant | null {
	try {
		const [previous] = cronOf(cron, timeZone).previousRuns(
			1,
			asDate(at + 1000),
		);
		return previous && instant(previous) <= at ? instant(previous) : null;
	} catch {
		return null;
	}
}
