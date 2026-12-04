import { ROLE_REFUSAL, RoleRefusal } from "@nightshift/auth";
import { SpaceNotFound } from "@nightshift/engine";
import { scheduleSchema } from "@nightshift/flows";
import { isTimeZone } from "@nightshift/time";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { output } from "../output";
import { ownerOnly, protectedProcedure, refusalError } from "../procedures";
import { runSummarySchema } from "../runs";
import {
	cronPreviewSchema,
	scheduleIssueSchema,
	scheduleListSchema,
	schedulePauseSchema,
} from "./schemas";

const timeZoneSchema = z.string().refine(isTimeZone, {
	message: "Choose a time zone such as Europe/Amsterdam.",
});

const scheduleProcedure = protectedProcedure.use(async ({ next }) => {
	try {
		return await next();
	} catch (error) {
		if (error instanceof RoleRefusal) throw refusalError(ROLE_REFUSAL);
		if (error instanceof SpaceNotFound) {
			throw new ORPCError("NOT_FOUND", {
				message: error.message,
				cause: error,
			});
		}
		throw error;
	}
});

const oneScheduleSchema = z.object({
	projectId: z.string(),
	scheduleId: z.string(),
});

export const schedules = {
	list: scheduleProcedure
		.route({
			summary:
				"Lists the schedules of a project, with the next start and how the last one went.",
		})
		.output(output(scheduleListSchema))
		.input(z.object({ projectId: z.string() }))
		.handler(({ context, input }) =>
			context.space.listSchedules(input.projectId),
		),
	save: scheduleProcedure
		.use(ownerOnly)
		.route({
			summary:
				"Replaces the schedules of a project, also with problems, and returns the problems.",
		})
		.output(output(z.array(scheduleIssueSchema)))
		.input(
			z.object({
				projectId: z.string(),
				schedules: z.array(scheduleSchema),
				timeZone: timeZoneSchema.optional(),
			}),
		)
		.handler(({ context, input }) =>
			context.space.saveSchedules(
				input.projectId,
				input.schedules,
				input.timeZone,
			),
		),
	pauseTonight: scheduleProcedure
		.route({
			summary:
				"Skips a schedule's starts tonight, until the next morning, then it starts as before.",
		})
		.output(output(schedulePauseSchema))
		.input(oneScheduleSchema)
		.handler(({ context, input }) =>
			context.space.pauseScheduleTonight(input.projectId, input.scheduleId),
		),
	resumeTonight: scheduleProcedure
		.route({
			summary:
				"Ends a schedule's pause tonight, so it starts at its next time again.",
		})
		.output(output(schedulePauseSchema))
		.input(oneScheduleSchema)
		.handler(({ context, input }) =>
			context.space.resumeScheduleTonight(input.projectId, input.scheduleId),
		),
	runNow: scheduleProcedure
		.route({
			summary:
				"Starts a schedule's run now, with its own inputs and Device, as if it fired.",
		})
		.output(output(runSummarySchema))
		.input(oneScheduleSchema)
		.handler(({ context, input }) =>
			context.space.runScheduleNow(input.projectId, input.scheduleId),
		),
	preview: protectedProcedure
		.route({
			summary:
				"Reads a cron line: how it reads, and its next times on the given clock.",
		})
		.output(output(cronPreviewSchema))
		.input(
			z.object({
				cron: z.string(),
				count: z.number().int().min(1).max(10).optional(),
				timeZone: timeZoneSchema.optional(),
			}),
		)
		.handler(({ context, input }) => context.space.previewCron(input)),
};
