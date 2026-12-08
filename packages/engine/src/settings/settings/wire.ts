import type { ComputerAccess } from "../../access";
import { NIGHT_SHIFT } from "../../contract";
import type { DeviceDocument } from "../../documents";
import { DEFAULT_EMBEDDING_MODEL } from "../../knowledge";
import { yjsSavedSettings } from "./adapters/out/yjs-saved-settings";
import { saveSettings } from "./application/save-settings";
import { viewSettings } from "./application/view-settings";
import { type RunSettings, runSettingsOf } from "./domain/run-settings";
import type { Settings, SettingsPatch } from "./domain/setting-defs";
import {
	currentSettings,
	type SavedValues,
	type SettingsGround,
	type SettingsView,
} from "./domain/setting-fields";

export type SettingsStore = {
	current(): Settings;
	view(): SettingsView;
	save(patch: SettingsPatch): Promise<SettingsView>;
	run(): RunSettings;
	onChange(listener: () => void): () => void;
};

export type WiredSettings = SettingsStore & {
	viewSettings: ReturnType<typeof viewSettings>;
	saveSettings: ReturnType<typeof saveSettings>;
};

export function wireSettings(deps: {
	computerAccess: Pick<ComputerAccess, "openComputer">;
	document: DeviceDocument;
	env: Readonly<Record<string, string | undefined>>;
}): WiredSettings {
	const { computerAccess } = deps;
	const saved = yjsSavedSettings(deps.document);
	const ground: SettingsGround = {
		env: deps.env,
		embeddingModel: DEFAULT_EMBEDDING_MODEL,
	};
	const view = viewSettings({ computerAccess, saved, ground });
	const save = saveSettings({ computerAccess, saved, ground });
	let last: { values: SavedValues; settings: Settings } | null = null;
	const current = () => {
		const values = saved.read();
		if (last?.values !== values) {
			last = { values, settings: currentSettings(values, ground) };
		}
		return last.settings;
	};
	return {
		current,
		view: () => view(NIGHT_SHIFT),
		save: (patch) => save(NIGHT_SHIFT, patch),
		onChange: (listener) => saved.onChange(listener),
		run: () => runSettingsOf(current()),
		viewSettings: view,
		saveSettings: save,
	};
}
