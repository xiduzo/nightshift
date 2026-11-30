import type { Place } from "../capabilities";
import { MECHANISM as M } from "./kinds";

export const PACKAGE_INSIGHTS: Record<string, Place> = {
	client: M,
	ingest: "ingest",
	migrate: M,
	reports: "reports",
	schema: M,
};
