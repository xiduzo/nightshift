import type { Place } from "../capabilities";
import { MECHANISM as M } from "./kinds";

export const PACKAGE_NOTIFICATIONS: Record<string, Place> = {
	channels: M,
	contract: M,
	deliveries: M,
	desktop: M,
	notifications: "notifications",
};
