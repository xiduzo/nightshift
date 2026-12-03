import { messageOf } from "@nightshift/refusal";
import { isTimeZone } from "@nightshift/time";
import { latestCronTime, nextCronTimes } from "@nightshift/time/cron";
import { Cron } from "croner";
import { z } from "zod";

import type { FlowInputDef } from "../flow";
import { flowNameSchema, labelSchema } from "../nodes";
import { ruleProblem, templateRefs } from "../template";

export { isTimeZone, latestCronTime, nextCronTimes };

export const SCHEDULES_VERSION = 3;

export const scheduleIdSchema = z
	.string()
	.regex(
		/^[a-z0-9][a-z0-9-]{0,59}$/,
		"Use lowercase letters, digits and -, starting with a letter or digit.",
	);

export const timeOfDaySchema = z
	.string()
	.regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM, for example 07:00.");

export const DEFAULT_LATE_MINUTES = 15;
export const MAX_LATE_MINUTES = 7 * 24 * 60;

export const lateMinutesSchema = z
	.number()
	.int("Use whole minutes, for example 1440 for one day.")
	.min(1, "Use at least 1 minute.")
	.max(MAX_LATE_MINUTES, "Use at most 10080 minutes (7 days).");

const MAX_CLEANER_WAIT_MINUTES = 24 * 60;

const cleanerWaitMinutesSchema = z
	.number()
	.int("Use whole minutes, for example 360 for 6 hours.")
	.min(15, "Wait at least 15 minutes.")
	.max(MAX_CLEANER_WAIT_MINUTES, "Wait at most 1440 minutes (24 hours).");

export const webhookSecretSchema = z
	.string()
	.trim()
	.regex(
		/^\$\{[A-Za-z_][A-Za-z0-9_]{0,127}\}$/,
		// biome-ignore lint/suspicious/noTemplateCurlyInString: secret references, as a person writes them.
		"Name a secret as ${NAME}, for example ${GITHUB_HOOK_SECRET}.",
	);

export const scheduleWebhookSchema = z.object({
	secret: webhookSecretSchema,
	when: z.string().trim().min(1).optional(),
});

export const scheduleSignalSchema = z.object({
	name: labelSchema,
	key: z.string().trim().min(1).optional(),
});

export const scheduleSchema = z.object({
	id: scheduleIdSchema,
	flow: flowNameSchema.optional(),
	inputs: z.record(z.string(), z.json()).default({}),
	cron: z.string().trim().min(1, "Enter a cron expression.").optional(),
	webhook: scheduleWebhookSchema.optional(),
	signal: scheduleSignalSchema.optional(),
	scorePullRequests: z.boolean().optional(),
	stopAt: timeOfDaySchema.optional(),
	lateMinutes: lateMinutesSchema.optional(),
	cleanerWaitMinutes: cleanerWaitMinutesSchema.optional(),
	timeZone: z.string().trim().min(1).max(64).optional(),
	baseRef: z.string().trim().min(1).optional(),
	enabled: z.boolean().default(true),
	pausedUntil: z.number().int().positive().optional(),
	person: z.string().trim().min(1).max(128).optional(),
});

export const schedulesFileSchema = z.object({
	version: z.literal(SCHEDULES_VERSION),
	schedules: z.array(scheduleSchema).default([]),
});

export type Schedule = z.infer<typeof scheduleSchema>;

export type ScheduleIssue = {
	severity: "error" | "warning";
	message: string;
	scheduleId?: string;
};

export type ScheduleFlowInfo = {
	inputs: readonly FlowInputDef[];
	errorCount: number;
};

function cronOf(cron: string, timeZone?: string): Cron {
	return new Cron(cron.trim(), {
		mode: "5-part",
		...(timeZone ? { timezone: timeZone } : {}),
	});
}

export function cronError(cron: string): string | null {
	try {
		cronOf(cron);
		return null;
	} catch (error) {
		const message = messageOf(error);
		return message.replace(/^CronPattern: /, "");
	}
}

export function nextTimeOfDay(
	hhmm: string,
	after: number,
	timeZone?: string,
): number | null {
	if (!timeOfDaySchema.safeParse(hhmm).success) return null;
	const [hours, minutes] = hhmm.split(":").map(Number);
	return (
		nextCronTimes(`${minutes} ${hours} * * *`, after, 1, timeZone)[0] ?? null
	);
}

const DAY_NAMES = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAYS = [1, 2, 3, 4, 5];
const WEEKEND = [0, 6];

function parseDays(field: string): number[] | null {
	if (field === "*") return [0, 1, 2, 3, 4, 5, 6];
	const day = (text: string): number | null => {
		const name = DAY_NAMES.indexOf(text.toLowerCase());
		if (name >= 0) return name;
		if (!/^\d$/.test(text)) return null;
		const n = Number(text);
		return n === 7 ? 0 : n <= 6 ? n : null;
	};
	const days = new Set<number>();
	for (const part of field.split(",")) {
		const range = part.split("-");
		if (range.length === 1) {
			const d = day(part);
			if (d === null) return null;
			days.add(d);
		} else if (range.length === 2) {
			const from = day(range[0] ?? "");
			const toText = range[1] ?? "";
			const to = toText === "7" ? 7 : day(toText);
			if (from === null || to === null || to < from) return null;
			for (let d = from; d <= to; d++) days.add(d % 7);
		} else {
			return null;
		}
	}
	return [...days].sort((a, b) => a - b);
}

function sameDays(a: readonly number[], b: readonly number[]): boolean {
	return a.length === b.length && a.every((day, index) => day === b[index]);
}

export type TimeAndDays = {
	time: string;
	days: number[];
};

export function cronToTimeAndDays(cron: string): TimeAndDays | null {
	const fields = cron.trim().split(/\s+/);
	if (fields.length !== 5) return null;
	const [minute, hour, dom, month, dow] = fields as [
		string,
		string,
		string,
		string,
		string,
	];
	if (!/^\d{1,2}$/.test(minute) || !/^\d{1,2}$/.test(hour)) return null;
	if (dom !== "*" || month !== "*") return null;
	const m = Number(minute);
	const h = Number(hour);
	if (m > 59 || h > 23) return null;
	const days = parseDays(dow);
	if (!days || days.length === 0) return null;
	return {
		time: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`,
		days,
	};
}

export function timeAndDaysToCron({ time, days }: TimeAndDays): string | null {
	if (!timeOfDaySchema.safeParse(time).success) return null;
	const unique = [...new Set(days.map((d) => d % 7))].sort((a, b) => a - b);
	if (unique.length === 0) return null;
	const [hours, minutes] = time.split(":").map(Number);
	let dow: string;
	if (unique.length === 7) dow = "*";
	else if (sameDays(unique, WEEKDAYS)) dow = "1-5";
	else dow = unique.join(",");
	return `${minutes} ${hours} * * ${dow}`;
}

export function lateMinutesOf(schedule: Pick<Schedule, "lateMinutes">): number {
	return schedule.lateMinutes ?? DEFAULT_LATE_MINUTES;
}

export function describeCron(cron: string): string {
	const line = cron.trim().replace(/\s+/g, " ");
	const timeAndDays = cronToTimeAndDays(line);
	if (timeAndDays) {
		const { time, days } = timeAndDays;
		if (days.length === 7) return `every day at ${time}`;
		if (sameDays(days, WEEKDAYS)) return `weekdays at ${time}`;
		if (sameDays(days, WEEKEND)) return `weekends at ${time}`;
		const ordered = [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
		return `${ordered.map((d) => DAY_LABELS[d]).join(", ")} at ${time}`;
	}
	const fields = line.split(" ");
	if (fields.length === 5 && fields.slice(1).every((f) => f === "*")) {
		const minute = fields[0] ?? "";
		if (minute === "*") return "every minute";
		const step = /^\*\/(\d{1,2})$/.exec(minute);
		if (step) return `every ${Number(step[1])} minutes`;
		if (/^\d{1,2}$/.test(minute) && Number(minute) <= 59) {
			return `every hour at :${minute.padStart(2, "0")}`;
		}
	}
	return line;
}

function isEmpty(value: unknown): boolean {
	return (
		value === undefined ||
		value === null ||
		(typeof value === "string" && value.trim() === "")
	);
}

export function validateSchedules(
	schedules: readonly Schedule[],
	flows: Readonly<Record<string, ScheduleFlowInfo | null>>,
): ScheduleIssue[] {
	const issues: ScheduleIssue[] = [];
	const seen = new Set<string>();
	for (const schedule of schedules) {
		const error = (message: string) =>
			issues.push({ severity: "error", message, scheduleId: schedule.id });
		if (seen.has(schedule.id)) {
			error(`Another schedule has the id "${schedule.id}".`);
		}
		seen.add(schedule.id);

		const { cron, webhook, signal } = schedule;
		if (cron !== undefined && webhook !== undefined) {
			error(
				"A schedule runs at set times or when a webhook arrives, not both.",
			);
		} else if (cron === undefined && webhook === undefined) {
			error(
				"Choose when this schedule runs: at set times or when a webhook arrives.",
			);
		}
		if (cron !== undefined) {
			const cronProblem = cronError(cron);
			if (cronProblem)
				error(`The cron expression is not valid: ${cronProblem}`);
		}
		if (schedule.timeZone !== undefined && !isTimeZone(schedule.timeZone)) {
			error(
				`The time zone "${schedule.timeZone}" is not valid. Use a name such as Europe/Amsterdam.`,
			);
		}
		if (signal !== undefined && webhook === undefined) {
			error("Only a schedule that waits for a webhook can send a signal.");
		}
		if (schedule.lateMinutes !== undefined && cron === undefined) {
			error("Only a schedule that runs at set times can start late.");
		}
		if (schedule.scorePullRequests === true && webhook === undefined) {
			error(
				"Only a schedule that waits for a webhook can score pull requests.",
			);
		}
		const whenProblem = webhook?.when ? ruleProblem(webhook.when) : null;
		if (whenProblem) error(`The webhook's rule is not valid: ${whenProblem}`);
		const keyProblem = signal?.key ? ruleProblem(signal.key) : null;
		if (keyProblem) error(`The signal's key is not valid: ${keyProblem}`);

		if (schedule.flow === undefined) {
			if (
				webhook === undefined ||
				(signal === undefined && schedule.scorePullRequests !== true)
			) {
				error("Choose a flow.");
			} else if (Object.keys(schedule.inputs).length > 0) {
				error("A schedule without a flow has no inputs.");
			}
			continue;
		}
		if (!Object.hasOwn(flows, schedule.flow)) {
			error(`The flow "${schedule.flow}" does not exist.`);
			continue;
		}
		const flow = flows[schedule.flow];
		if (!flow) {
			error(`The flow "${schedule.flow}" is not valid. Open it and fix it.`);
			continue;
		}
		if (flow.errorCount > 0) {
			error(
				`The flow "${schedule.flow}" has ${flow.errorCount === 1 ? "an error" : `${flow.errorCount} errors`}. Fix the flow so this schedule can run.`,
			);
		}
		const declared = new Map(flow.inputs.map((input) => [input.name, input]));
		for (const name of Object.keys(schedule.inputs)) {
			if (!declared.has(name)) {
				error(`The flow "${schedule.flow}" has no input "${name}".`);
			}
		}
		for (const input of flow.inputs) {
			const value = schedule.inputs[input.name];
			if (isEmpty(value)) {
				const hasDefault =
					input.default !== undefined && input.default.trim() !== "";
				if (input.required && !hasDefault) {
					error(`The input "${input.label ?? input.name}" needs a value.`);
				}
				continue;
			}
			if (webhook !== undefined && typeof value === "string") {
				const refs = templateRefs(value);
				if (refs.some((ref) => ref.name !== "event")) {
					error(
						`The input "${input.name}" can read only the webhook, as {{event.body.number}} or {{event.headers.x-github-event}}.`,
					);
				}
				if (refs.length > 0) continue;
			}
			if ((input.type ?? "text") === "json" && typeof value === "string") {
				try {
					JSON.parse(value);
				} catch {
					error(`The value of input "${input.name}" is not valid JSON.`);
				}
			}
		}
	}
	return issues;
}
