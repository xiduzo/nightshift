import type { Place } from "../capabilities";
import { MECHANISM as M } from "./kinds";

export const PACKAGE_DAEMON: Record<string, Place> = {
	assistant: "assistant",
	agents: "agents",
	http: M,
	"keep-awake": M,
	notifications: "notifications",
	runtime: M,
	sync: M,
	telemetry: M,
};
