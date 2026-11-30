import type { Place } from "../capabilities";
import { MECHANISM as M } from "./kinds";

export const PACKAGE_TELEMETRY: Record<string, Place> = {
	conventions: M,
	otlp: M,
	requests: M,
	runs: "runs",
	sessions: M,
	usage: M,
};
