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
	ends: z.boolean(),
	gate: z
		.object({ nodeId: z.string(), lastAsked: z.boolean().nullable() })
		.nullable(),
	steps: z.number().nullable(),
	leftMs: timeRangeSchema.nullable(),
	extraMs: timeRangeSchema.nullable(),
	lastTimes: z.number().nullable(),
	lastTry: z.number().nullable(),
});

export const runForecastSchema = exact<RunForecast>()(
	z.object({
		basis: z.enum(["none", "last", "range", "usual"]),
		runs: z.number(),
		changed: z.object({ at: z.number(), runsBefore: z.number() }).nullable(),
		nodeId: z.string().nullable(),
		nodeStartedAt: z.number().nullable(),
		stepAt: z.number(),
		stepsTotal: z.number().nullable(),
		lastMs: z.number().nullable(),
		stepMs: timeRangeSchema.nullable(),
		lastStepMs: z.number().nullable(),
		leftMs: timeRangeSchema.nullable(),
		aheadMs: z.array(z.number()),
		routes: z.array(routeSchema),
	}),
);
