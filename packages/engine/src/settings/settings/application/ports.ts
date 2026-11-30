import type { SavedValues } from "../domain/setting-fields";
import type { SettingsWrite } from "../domain/settings-patch";

export type SavedSettings = {
	read(): SavedValues;
	write(plan: SettingsWrite): Promise<void>;
	onChange(listener: () => void): () => void;
};
