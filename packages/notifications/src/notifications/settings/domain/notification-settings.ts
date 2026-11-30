import {
	GATE_URGENCIES,
	type GateUrgency,
	gateUrgencySchema,
} from "@nightshift/flows";
import { isTimeZone, minuteOfDay } from "@nightshift/time";
import { z } from "zod";

const timeOfDaySchema = z
	.string()
	.regex(/^([01]\d|2[0-3]):[0-5]\d$/, { message: "Use a time like 22:00." });

const timeZoneSchema = z.string().trim().min(1).max(64).refine(isTimeZone, {
	message: "Use a time zone like Europe/Amsterdam.",
});

const eventsSchema = z.object({
	gateOpened: z.boolean(),
	runFinished: z.boolean(),
	runFailed: z.boolean(),
	deviceWait: z.boolean(),
});

const quietHoursSchema = z.object({
	start: timeOfDaySchema,
	end: timeOfDaySchema,
});

const screensSchema = z.object({
	web: z.boolean(),
	expo: z.boolean(),
	desktop: z.boolean(),
});

const pushUrgenciesSchema = z
	.array(gateUrgencySchema)
	.max(GATE_URGENCIES.length);

const DEFAULT_PUSH_URGENCIES: readonly GateUrgency[] = ["now"];

function urgenciesOf(list: readonly GateUrgency[]): GateUrgency[] {
	return GATE_URGENCIES.filter((urgency) => list.includes(urgency));
}

export const notificationSettingsSchema = z.object({
	events: eventsSchema,
	quietHours: quietHoursSchema.nullable(),
	timeZone: timeZoneSchema,
	screens: screensSchema,
	holdMinutes: z.number().int().min(0).max(60),
	pushUrgencies: pushUrgenciesSchema,
});
export type NotificationSettings = z.infer<typeof notificationSettingsSchema>;

export const notificationSettingsPatchSchema = z
	.object({
		events: eventsSchema.partial().optional(),
		quietHours: quietHoursSchema.nullable().optional(),
		timeZone: timeZoneSchema.optional(),
		screens: screensSchema.partial().optional(),
		holdMinutes: notificationSettingsSchema.shape.holdMinutes.optional(),
		pushUrgencies: pushUrgenciesSchema.optional(),
	})
	.strict();
export type NotificationSettingsPatch = z.infer<
	typeof notificationSettingsPatchSchema
>;

const DEFAULT_HOLD_MINUTES = 3;

export function defaultSettings(timeZone: string): NotificationSettings {
	return {
		events: {
			gateOpened: true,
			runFinished: true,
			runFailed: true,
			deviceWait: true,
		},
		quietHours: null,
		timeZone,
		screens: { web: true, expo: true, desktop: true },
		holdMinutes: DEFAULT_HOLD_MINUTES,
		pushUrgencies: [...DEFAULT_PUSH_URGENCIES],
	};
}

export function applyPatch(
	current: NotificationSettings,
	patch: NotificationSettingsPatch,
): NotificationSettings {
	return notificationSettingsSchema.parse({
		events: { ...current.events, ...patch.events },
		quietHours:
			patch.quietHours === undefined ? current.quietHours : patch.quietHours,
		timeZone: patch.timeZone ?? current.timeZone,
		screens: { ...current.screens, ...patch.screens },
		holdMinutes: patch.holdMinutes ?? current.holdMinutes,
		pushUrgencies: urgenciesOf(patch.pushUrgencies ?? current.pushUrgencies),
	});
}

export type StoredSettings = Omit<
	NotificationSettings,
	"screens" | "pushUrgencies"
> & { screens: unknown; pushUrgencies: unknown };

export function settingsOfStored(
	stored: StoredSettings,
	fallbackZone: string,
): NotificationSettings {
	const screens = screensSchema.partial().catch({}).parse(stored.screens);
	const defaults = defaultSettings(fallbackZone);
	return {
		events: stored.events,
		quietHours: stored.quietHours,
		timeZone: isTimeZone(stored.timeZone) ? stored.timeZone : fallbackZone,
		screens: { ...defaults.screens, ...screens },
		holdMinutes: stored.holdMinutes,
		pushUrgencies: urgenciesOf(
			pushUrgenciesSchema
				.catch([...DEFAULT_PUSH_URGENCIES])
				.parse(stored.pushUrgencies),
		),
	};
}

const minutesOf = (time: string) => {
	const [hour = 0, minute = 0] = time.split(":").map(Number);
	return hour * 60 + minute;
};

export function pushesUrgency(
	settings: Pick<NotificationSettings, "pushUrgencies">,
	urgency: GateUrgency,
): boolean {
	return settings.pushUrgencies.includes(urgency);
}

export function inQuietHours(
	settings: Pick<NotificationSettings, "quietHours" | "timeZone">,
	at: number,
): boolean {
	const window = settings.quietHours;
	if (!window) return false;
	const start = minutesOf(window.start);
	const end = minutesOf(window.end);
	if (start === end) return false;
	const now = minuteOfDay(at, settings.timeZone);
	return start < end ? now >= start && now < end : now >= start || now < end;
}
