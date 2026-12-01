import { onOff } from "./env-values";
import {
	DEFS,
	type Def,
	type GroundDefaults,
	SETTING_KEYS,
	type SettingKey,
	type Settings,
} from "./setting-defs";

export type SettingsGround = GroundDefaults & {
	env: Readonly<Record<string, string | undefined>>;
};

export type SettingSource = "saved" | "env" | "default";

export type SettingField = {
	source: SettingSource;
	default: unknown;
	env?: string;
	envValue?: unknown;
	locked?: string;
};

export type SettingsView = {
	values: Settings;
	fields: Record<SettingKey, SettingField>;
};

export type SavedValues = ReadonlyMap<SettingKey, unknown>;

export const SCHEDULER_LOCK =
	"Night Shift was started with schedules turned off. You cannot turn them on here. To turn them on, start Night Shift again with schedules on.";

export const USAGE_LOCK =
	"Night Shift was started with anonymous usage turned off. You cannot turn it on here. Start Night Shift again with usage on.";

export function savedValues(
	entries: Iterable<[string, unknown]>,
): Map<SettingKey, unknown> {
	const out = new Map<SettingKey, unknown>();
	for (const [key, value] of entries) {
		if (!Object.hasOwn(DEFS, key)) continue;
		const parsed = DEFS[key as SettingKey].schema.safeParse(value);
		if (parsed.success) out.set(key as SettingKey, parsed.data);
	}
	return out;
}

function defOf(
	key: SettingKey,
	ground: SettingsGround,
): Def<unknown> & { default: unknown } {
	const def: Def<unknown> = DEFS[key];
	return "default" in def ? def : { ...def, default: def.fromGround(ground) };
}

export function defaultOf(key: SettingKey, ground: SettingsGround): unknown {
	return defOf(key, ground).default;
}

export function fromEnv(key: SettingKey, ground: SettingsGround): unknown {
	const def = defOf(key, ground);
	if (!def.env || !def.fromEnv) return undefined;
	const raw = ground.env[def.env];
	if (raw === undefined) return undefined;
	const value = def.fromEnv(raw);
	return value !== undefined && def.schema.safeParse(value).success
		? value
		: undefined;
}

function envIs(ground: SettingsGround, name: string, expected: string) {
	return ground.env[name]?.trim().toLowerCase() === expected;
}

function schedulerLocked(ground: SettingsGround): boolean {
	return envIs(ground, "NIGHTSHIFT_SCHEDULER", "off");
}

function usageLocked(ground: SettingsGround): boolean {
	return (
		envIs(ground, "DO_NOT_TRACK", "1") ||
		envIs(ground, "OTEL_SDK_DISABLED", "true") ||
		onOff(ground.env.NIGHTSHIFT_USAGE ?? "") === false
	);
}

export function settingField(
	key: SettingKey,
	saved: SavedValues,
	ground: SettingsGround,
): { value: unknown } & SettingField {
	const def = defOf(key, ground);
	const envValue = fromEnv(key, ground);
	const base = {
		default: def.default,
		...(def.env ? { env: def.env } : {}),
		...(envValue !== undefined ? { envValue } : {}),
	};
	if (key === "scheduler" && schedulerLocked(ground)) {
		return {
			value: false,
			source: "env",
			...base,
			locked: SCHEDULER_LOCK,
		};
	}
	if (key === "usage" && usageLocked(ground)) {
		return {
			value: false,
			source: "env",
			...base,
			locked: USAGE_LOCK,
		};
	}
	if (saved.has(key))
		return { value: saved.get(key), source: "saved", ...base };
	if (envValue !== undefined)
		return { value: envValue, source: "env", ...base };
	return { value: def.default, source: "default", ...base };
}

export function currentSettings(
	saved: SavedValues,
	ground: SettingsGround,
): Settings {
	return Object.fromEntries(
		SETTING_KEYS.map((key) => [key, settingField(key, saved, ground).value]),
	) as Settings;
}

export function settingsView(
	saved: SavedValues,
	ground: SettingsGround,
): SettingsView {
	const fields = {} as Record<SettingKey, SettingField>;
	for (const key of SETTING_KEYS) {
		const { value: _value, ...rest } = settingField(key, saved, ground);
		fields[key] = rest;
	}
	return { values: currentSettings(saved, ground), fields };
}
