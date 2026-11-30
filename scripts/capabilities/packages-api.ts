import type { Place } from "../capabilities";
import { MECHANISM as M } from "./kinds";

export const PACKAGE_API: Record<string, Place> = {
	assistant: "assistant",
	settings: "settings",
	dashboard: "dashboard",
	devices: "devices",
	flows: "flows",
	gates: "gates",
	knowledge: "knowledge",
	notifications: "notifications",
	projects: "projects",
	runs: "runs",
	schedules: "schedules",
	spaces: "spaces",
	usage: M,
};
