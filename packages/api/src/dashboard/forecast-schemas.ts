import type { RunForecast } from "@nightshift/engine";
import { z } from "zod";

import { exact } from "../output";

const timeRangeSchema = z.object({
	min: z.number(),
	median: z.number(),
	max: z.number(),
	count: z.number(),
});

const routeSchema = z.object({
	outcome: z.string(),
	from: z.string(),
	to: z.string(),
	kind: z.enum(["ahead", "back"]),
	asksYou: z.boolean(),
	leftMs: timeRangeSchema.nullable(),
	extraMs: z.number().nullable(),
	lastTimes: z.number().nullable(),
});

export const runForecastSchema = exact<RunForecast>()(
	z.object({
		basis: z.enum(["none", "last", "range", "usual"]),
		runs: z.number(),
		changedAt: z.number().nullable(),
		nodeId: z.string().nullable(),
		nodeStartedAt: z.number().nullable(),
		stepsDone: z.number(),
		stepsUsual: z.number().nullable(),
		lastMs: z.number().nullable(),
		usualMs: timeRangeSchema.nullable(),
		leftMs: timeRangeSchema.nullable(),
		routes: z.array(routeSchema),
	}),
);
