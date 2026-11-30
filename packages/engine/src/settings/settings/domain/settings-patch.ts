import { Refusal } from "@nightshift/refusal";
import {
	SETTING_KEYS,
	type SettingKey,
	type SettingsPatch,
	settingsPatchSchema,
} from "./setting-defs";
import {
	currentSettings,
	defaultOf,
	fromEnv,
	type SavedValues,
	type SettingsGround,
} from "./setting-fields";

export const FIRST_WAIT_TOO_LONG =
	"The first usage-limit wait cannot be longer than the longest one.";

export type SettingsWrite = {
	set: [SettingKey, unknown][];
	forget: SettingKey[];
};

export function planSettingsSave(
	patch: SettingsPatch,
	saved: SavedValues,
	ground: SettingsGround,
): SettingsWrite {
	const parsed = settingsPatchSchema.parse(patch);
	const after = (key: SettingKey) => {
		const value = parsed[key];
		if (value === undefined) return currentSettings(saved, ground)[key];
		if (value === null) return fromEnv(key, ground) ?? defaultOf(key, ground);
		return value;
	};
	const waits = {
		first: after("usageLimitFirstWaitMinutes") as number,
		max: after("usageLimitMaxWaitMinutes") as number,
	};
	if (waits.first > waits.max) {
		throw new Refusal("invalid", FIRST_WAIT_TOO_LONG);
	}
	const write: SettingsWrite = { set: [], forget: [] };
	for (const key of SETTING_KEYS) {
		const value = parsed[key];
		if (value === null) write.forget.push(key);
		else if (value !== undefined) write.set.push([key, value]);
	}
	if (typeof parsed.usage === "boolean") write.set.push(["usageSeen", true]);
	return write;
}
