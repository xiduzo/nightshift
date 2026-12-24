import type { Schedule } from "@nightshift/flows";
import { scheduleKey } from "./schedule-history";

export type WebhookAnswer =
	| { kind: "accepted" }
	| { kind: "filtered" }
	| { kind: "refused"; reason: string }
	| { kind: "not-found" };

export type WebhookDelivery = {
	at: number;
	result: "accepted" | "filtered" | "refused";
	reason: string | null;
	runId: string | null;
	woke: number;
};

export type SignalWakes = {
	woke: number;
	otherKey: number;
	noRule: number;
	elsewhere: number;
	gone: number;
	failed: number;
};

export type WebhookSignal = Omit<SignalWakes, "woke"> & {
	name: string;
	key: string | null;
};

const RECORDED_KEY_CHARS = 200;

const KEY_CUT_MARK = "…";

export function recordedKey(key: string | null): string | null {
	if (key === null || key.length <= RECORDED_KEY_CHARS) return key;
	const kept = key
		.slice(0, RECORDED_KEY_CHARS - KEY_CUT_MARK.length)
		.replace(/[\uD800-\uDBFF]$/, "");
	return `${kept}${KEY_CUT_MARK}`;
}

export type WebhookReceivedFact = {
	projectId: string;
	scheduleId: string;
	at: number;
	result: "accepted" | "filtered";
	runId: string | null;
	woke: number;
	signal: WebhookSignal | null;
	error: string | null;
};

export const DELIVERIES_SHOWN = 10;

export function webhookScheduleOf(
	schedules: readonly Schedule[],
	scheduleId: string,
): Schedule | null {
	const schedule = schedules.find((one) => one.id === scheduleId);
	return schedule?.webhook ? schedule : null;
}

export const WEBHOOK_SECRET_WORDS = {
	noValue: (secretName: string | null) =>
		`The secret ${secretName ?? "of this schedule"} has no value here. Add it on the project's Secrets page.`,
	wrong: "The secret did not match.",
	none: "The request had no secret.",
} as const;

export async function webhookRefusal(
	schedule: Schedule,
	schedulesOn: () => boolean,
	firesHere: () => Promise<boolean>,
): Promise<string | null> {
	if (!schedule.enabled) return "The schedule is paused.";
	if (!schedulesOn()) return "Schedules are paused.";
	if (!(await firesHere())) {
		return "The Host of this Space takes this webhook. Send it there.";
	}
	return null;
}

export const WEBHOOK_ERROR_WORDS = {
	rule: (error: string) => `The rule failed: ${error}`,
	signalKey: (error: string) => `The signal's key failed: ${error}`,
} as const;

export type WebhookRefusals = {
	add(projectId: string, scheduleId: string, at: number, reason: string): void;
	of(projectId: string, scheduleId: string): WebhookDelivery[];
};

export function createWebhookRefusals(): WebhookRefusals {
	const refusals = new Map<string, WebhookDelivery[]>();
	return {
		add(projectId, scheduleId, at, reason) {
			const key = scheduleKey(projectId, scheduleId);
			const list = refusals.get(key) ?? [];
			list.unshift({ at, result: "refused", reason, runId: null, woke: 0 });
			refusals.set(key, list.slice(0, DELIVERIES_SHOWN));
		},
		of: (projectId, scheduleId) =>
			refusals.get(scheduleKey(projectId, scheduleId)) ?? [],
	};
}

export function deliveryOf(
	fact: Omit<WebhookReceivedFact, "signal">,
): WebhookDelivery {
	const { at, result, runId, woke, error } = fact;
	return { at, result, reason: error, runId, woke };
}

export function latestDeliveries(
	logged: readonly WebhookDelivery[],
	refused: readonly WebhookDelivery[],
): WebhookDelivery[] {
	return [...logged, ...refused]
		.sort((a, b) => b.at - a.at)
		.slice(0, DELIVERIES_SHOWN);
}
