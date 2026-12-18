import type { FlowRoutes } from "@nightshift/engine";
import { z } from "zod";

import { exact } from "../output";

const stationFactsSchema = z.object({
	visits: z.number(),
	runs: z.number(),
	costUsd: z.number(),
	ms: z.array(z.number()),
	outcomes: z.record(z.string(), z.number()),
});

export const flowRoutesSchema = exact<FlowRoutes>()(
	z.object({
		runs: z.number(),
		from: z.number().nullable(),
		to: z.number().nullable(),
		edges: z.record(z.string(), z.number()),
		stations: z.record(z.string(), stationFactsSchema),
		averageMs: z.number().nullable(),
		longestMs: z.number().nullable(),
		costUsd: z.number(),
		ends: z.array(
			z.object({
				nodeId: z.string().nullable(),
				status: z.string(),
				count: z.number(),
			}),
		),
		startsByHour: z.array(z.number()),
		cleanerByHour: z.array(z.number()),
		cleaner: z.object({ in: z.number(), of: z.number() }).nullable(),
		energyWh: z.number().nullable(),
		stops: z.array(
			z.object({
				nodeId: z.string(),
				count: z.number(),
				lastRunId: z.string(),
				lastAt: z.number(),
			}),
		),
		failedUsd: z.number(),
	}),
);
