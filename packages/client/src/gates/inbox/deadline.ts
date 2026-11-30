import { dayStart, formatTime, formatWeekday } from "../../time";
import { waitedText } from "./inbox";
import type { OpenGate } from "./types";

type GateDeadline = NonNullable<OpenGate["deadline"]>;

const DAY = 86_400_000;

const SOON_MS = 60 * 60_000;

function dayOf(epochMs: number): number {
	return dayStart(epochMs);
}

export function deadlineWhen(
	at: number,
	now: number,
): { time: string; day: string } {
	const days = Math.round((dayOf(at) - dayOf(now)) / DAY);
	const day =
		days <= 0 ? "" : days === 1 ? " tomorrow" : ` on ${formatWeekday(at)}`;
	const time = formatTime(at);
	return { time, day };
}

function askTakes(form: OpenGate["form"] | undefined): {
	full: string;
	short: string;
} | null {
	if (!form) return null;
	return form.default === undefined
		? { full: "the step fails", short: "Fails" }
		: { full: "Night Shift takes the default", short: "Takes the default" };
}

export function deadlineText(
	deadline: GateDeadline,
	now: number,
	form?: OpenGate["form"],
): string {
	const { time, day } = deadlineWhen(deadline.at, now);
	const takes = askTakes(form)?.full ?? `Night Shift picks ${deadline.choose}`;
	return `If nobody answers, ${takes} at ${time}${day}.`;
}

export function deadlineSoon(
	deadline: GateDeadline | null,
	now: number,
	form?: OpenGate["form"],
): string | null {
	if (!deadline) return null;
	const left = deadline.at - now;
	if (left <= 0 || left > SOON_MS) return null;
	const takes = askTakes(form)?.short ?? `Picks ${deadline.choose}`;
	return `${takes} in ${waitedText(left)}`;
}
