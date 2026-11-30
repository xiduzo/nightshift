import { formatClock } from "@nightshift/time";

import { type LookSignal, signalTitle } from "../../../contract";

export type NoticeKind =
	| "gate-opened"
	| "run-finished"
	| "run-failed"
	| "device-wait"
	| "schedule-missed"
	| "flow-needs-a-look";

export function titleOf(kind: NoticeKind): string {
	switch (kind) {
		case "gate-opened":
			return "A Gate waits for you";
		case "run-finished":
			return "A run finished";
		case "run-failed":
			return "A run failed";
		case "device-wait":
			return "A step waits for a device";
		case "schedule-missed":
			return "A schedule did not start";
		case "flow-needs-a-look":
			return "A flow needs a look";
	}
}

export function gatesWaitingTitle(count: number): string {
	return count === 1 ? "1 Gate waits for you" : `${count} Gates wait for you`;
}

export type NoticeWords = { title: string; body?: string };

export function scheduleMissedWords(missed: {
	flow: string;
	at: number;
	timeZone: string;
	now: number;
}): NoticeWords {
	const away = Math.max(0, missed.now - missed.at);
	const due = formatClock(missed.at, missed.at - away, missed.timeZone);
	const when = due.includes(" at ") ? `on ${due}` : `at ${due}`;
	return {
		title: titleOf("schedule-missed"),
		body: `${missed.flow} was due ${when}. Night Shift was off at that time.`,
	};
}

export function needsALookWords(turn: {
	flow: string;
	signal: LookSignal;
}): NoticeWords {
	return {
		title: turn.flow,
		body: `Needs a look. ${signalTitle(turn.signal)}.`,
	};
}

export function deviceWaitWords(wait: {
	flow: string;
	device: string | null;
	stopAt: number | null;
	timeZone: string;
	now: number;
}): NoticeWords {
	const title = `${wait.flow} waits for ${wait.device ?? "a device"}`;
	const next = "The step starts when the device is back.";
	if (wait.stopAt === null || wait.stopAt <= wait.now) {
		return { title, body: next };
	}
	const at = formatClock(wait.stopAt, wait.now, wait.timeZone);
	return {
		title,
		body: `${next} If it is not back by ${at}, the run stops.`,
	};
}
