import type { ScheduleList, SchedulePause } from "@nightshift/engine";
import { type ScheduleIssue, scheduleSchema } from "@nightshift/flows";
import { z } from "zod";

import { exact } from "../output";
import { runStatusSchema } from "../runs";

export const scheduleIssueSchema = exact<ScheduleIssue>()(
	z.object({
		severity: z.enum(["error", "warning"]),
		message: z.string(),
		scheduleId: z.string().optional(),
	}),
);

export const scheduleListSchema = exact<ScheduleList>()(
	z.object({
		path: z.string(),
		schedules: z.array(
			scheduleSchema.extend({
				nextAt: z.number().nullable(),
				last: z
					.discriminatedUnion("kind", [
						z.object({
							kind: z.literal("fired"),
							at: z.number(),
							runId: z.string(),
							runStatus: runStatusSchema.nullable(),
						}),
						z.object({
							kind: z.literal("failed"),
							at: z.number(),
							error: z.string(),
						}),
						z.object({
							kind: z.literal("skipped"),
							at: z.number(),
							reason: z.string(),
							runId: z.string().nullable(),
						}),
					])
					.nullable(),
				held: z
					.object({
						at: z.number(),
						startAt: z.number(),
						latest: z.number(),
						share: z.number(),
					})
					.nullable(),
				deliveries: z.array(
					z.object({
						at: z.number(),
						result: z.enum(["accepted", "filtered", "refused"]),
						reason: z.string().nullable(),
						runId: z.string().nullable(),
						woke: z.number(),
					}),
				),
				issues: z.array(scheduleIssueSchema),
			}),
		),
		issues: z.array(scheduleIssueSchema),
	}),
);

export const schedulePauseSchema = exact<SchedulePause>()(
	z.object({
		pausedUntil: z.number().nullable(),
		nextAt: z.number().nullable(),
	}),
);

export const cronPreviewSchema = z.object({
	error: z.string().nullable(),
	description: z.string().nullable(),
	times: z.array(z.number()),
});
