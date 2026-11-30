import type { Engine } from "../engine";
import { wireEngineDashboard } from "../wire-dashboard";

export function dashboardOver(space: Engine["space"]): Engine["dashboard"] {
	return wireEngineDashboard({ space });
}
