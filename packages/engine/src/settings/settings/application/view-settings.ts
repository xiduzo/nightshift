import type { ComputerAccess } from "../../../access";
import type { Actor } from "../../../contract";
import {
	type SettingsGround,
	type SettingsView,
	settingsView,
} from "../domain/setting-fields";
import type { SavedSettings } from "./ports";

export type ViewSettingsPorts = {
	computerAccess: Pick<ComputerAccess, "openComputer">;
	saved: Pick<SavedSettings, "read">;
	ground: SettingsGround;
};

export const viewSettings =
	(ports: ViewSettingsPorts) =>
	(actor: Actor): SettingsView => {
		ports.computerAccess.openComputer(actor);
		return settingsView(ports.saved.read(), ports.ground);
	};
