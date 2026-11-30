import { inMemoryComputer } from "../../../../access/computer/adapters/out/in-memory-computer";
import { NIGHT_SHIFT } from "../../../../contract";
import { saveSettings } from "../../application/save-settings";
import type { SettingKey, SettingsPatch } from "../../domain/setting-defs";
import { currentSettings, settingsView } from "../../domain/setting-fields";
import type { SettingsStore } from "../../wire";
import { inMemorySavedSettings } from "./in-memory-saved-settings";

export function inMemorySettings(
	initial: Partial<Record<SettingKey, unknown>> = {},
) {
	const saved = inMemorySavedSettings(
		Object.entries(initial) as [SettingKey, unknown][],
	);
	const ground = { env: {}, embeddingModel: "embedder" };
	const save = saveSettings({
		computerAccess: inMemoryComputer(),
		saved,
		ground,
	});
	const bound = {
		view: () => settingsView(saved.read(), ground),
		current: () => currentSettings(saved.read(), ground),
		save: (patch: SettingsPatch) => save(NIGHT_SHIFT, patch),
	} satisfies Partial<SettingsStore>;
	return { ...bound, saved };
}
