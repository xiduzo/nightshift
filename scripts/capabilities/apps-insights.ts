import type { Place } from "../capabilities";
import { MECHANISM as M } from "./kinds";

export const APP_INSIGHTS: Record<string, Place> = {
	"features/access": "access",
	"features/days": "days",
	"features/feedback": "feedback",
	"features/funnel": "funnel",
	"features/ingest": "ingest",
	"features/ladders": "ladders",
	"features/mix": "mix",
	"features/overview": "overview",
	"features/proof": "proof",
	"features/reports": "reports",
	"features/retention": "retention",
	"shared/api": M,
	"shared/config": M,
	"shared/format": M,
	"shared/page": M,
	"shared/rpc": M,
	"shared/shell": M,
};
