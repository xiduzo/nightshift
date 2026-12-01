import type { DashboardSummary } from "@nightshift/engine";
import { z } from "zod";

import { exact } from "../output";
import { runSummarySchema } from "../runs";
import {
	flowHealthRowSchema,
	latestReportSchema,
	spaceWatchSchema,
} from "./flow-health-schemas";
import { dayRangeSchema, topRows } from "./measure-schemas";

const dayRangeSummarySchema = z.object({
	range: dayRangeSchema,
	reports: topRows(
		latestReportSchema.extend({
			key: z.string(),
			group: z.string(),
			title: z.string(),
		}),
	),
	flows: topRows(flowHealthRowSchema).nullable(),
});

export const dashboardSummarySchema = exact<DashboardSummary>()(
	z.object({
		ranges: z.array(dayRangeSummarySchema),
		lastNight: z
			.object({
				latest: z.array(runSummarySchema.extend({ group: z.string() })),
			})
			.nullable(),
		flowHealth: topRows(flowHealthRowSchema).nullable(),
		watch: spaceWatchSchema,
	}),
);
