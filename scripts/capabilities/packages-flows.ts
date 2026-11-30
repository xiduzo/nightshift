import type { Place } from "../capabilities";
import { MECHANISM as M } from "./kinds";

export const PACKAGE_FLOWS: Record<string, Place> = {
	agents: "agents",
	assistant: "assistant",
	flows: "flows",
	flow: M,
	json: M,
	kits: M,
	lists: M,
	nodes: M,
	presets: M,
	recipes: M,
	schedules: "schedules",
	secrets: "secrets",
	sections: M,
	shapes: M,
	starters: M,
	template: M,
	validate: M,
};
