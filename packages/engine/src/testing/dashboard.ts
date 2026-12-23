import type { Engine } from "../engine";
import { defaultRunSettings } from "../settings";
import { wireEngineDashboard } from "../wire-dashboard";

export function dashboardOver(space: Engine["space"]): Engine["dashboard"] {
	return wireEngineDashboard({
		space,
		moveFacts: async () => new Map(),
		runPaths: async () => new Map(),
		settings: defaultRunSettings,
	});
}
