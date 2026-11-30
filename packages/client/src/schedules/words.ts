import { describeCron, type Schedule } from "@nightshift/flows";

import { dayStart, formatWeekday, now } from "../time";

export function scheduleName(
	schedule: Pick<Schedule, "id" | "flow" | "signal">,
): string {
	return schedule.flow ?? schedule.signal?.name ?? schedule.id;
}

export function scheduleWhen(
	schedule: Pick<Schedule, "cron" | "webhook">,
): string {
	if (schedule.webhook) return "When a webhook arrives";
	if (!schedule.cron) return "Never";
	const text = describeCron(schedule.cron);
	return text.charAt(0).toUpperCase() + text.slice(1);
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function dayWord(epochMs: number, at = now()): string {
	const days = Math.round((dayStart(epochMs) - dayStart(at)) / DAY_MS);
	if (days === -1) return "yesterday";
	if (days === 0) return "today";
	if (days === 1) return "tomorrow";
	return formatWeekday(epochMs);
}
