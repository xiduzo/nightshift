import type { Place } from "../capabilities";
import { MECHANISM as M, WIRING } from "./kinds";

export const PACKAGE_CLIENT: Record<string, Place> = {
	api: M,
	changes: M,
	dashboard: "dashboard",
	devices: "devices",
	flows: "flows",
	gates: "gates",
	widgets: "widgets",
	knowledge: "knowledge",
	live: WIRING,
	notifications: "notifications",
	projects: "projects",
	runs: "runs",
	schedules: "schedules",
	settings: "settings",
	spaces: "spaces",
	usage: M,
};
