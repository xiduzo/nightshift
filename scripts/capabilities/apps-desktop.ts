import type { Place } from "../capabilities";
import { MECHANISM as M } from "./kinds";

export const APP_DESKTOP: Record<string, Place> = {
	"features/daemon": M,
	"features/external": M,
	"features/moon": M,
	"features/notifications": "notifications",
	"features/updates": M,
	"features/watchdog": M,
};
