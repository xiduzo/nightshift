import { wireSpaces } from "@nightshift/auth";
import { now } from "@nightshift/time";
import { z } from "zod";
import { output } from "../output";
import { protectedProcedure } from "../procedures";
import { flowChangesSchema } from "./changes-schemas";
import { nightRangeSchema, timeZoneSchema } from "./measure-schemas";
import { spaceSpendSchema } from "./spend-schemas";
import { dashboardSummarySchema } from "./summary-schemas";

export const dashboard = {
	summary: protectedProcedure
		.route({
			summary:
				"Computes the dashboard of the Space, of one project, or of every Space you are in.",
		})
		.output(output(dashboardSummarySchema))
		.input(
			z
				.object({
					projectId: z.string().optional(),
					timeZone: timeZoneSchema,
					everySpace: z.boolean().optional(),
				})
				.default({ timeZone: "UTC" }),
		)
		.handler(async ({ context, input }) => {
			const read = { now: now(), timeZone: input.timeZone };
			const { dashboard } = context.engine;
			if (input.projectId !== undefined) {
				return dashboard.readProjectDashboard(context.actor, {
					spaceId: context.spaceId,
					projectId: input.projectId,
					...read,
				});
			}
			const personId = context.session.user.id;
			const spaceIds = input.everySpace
				? (
						await wireSpaces({ db: context.db }).listSpaces({
							personId,
						})
					).map((space) => space.id)
				: [context.spaceId];
			return dashboard.readSpacesDashboard(context.actor, {
				spaceIds,
				...read,
			});
		}),
	changes: protectedProcedure
		.route({
			summary:
				"Compares the runs of one flow before and after its last change and before and since each kept note that reached it, and over some days against the days before, and lists the next changes to try.",
		})
		.output(output(flowChangesSchema))
		.input(
			z.object({
				projectId: z.string(),
				flowName: z.string().min(1),
				nights: nightRangeSchema,
				timeZone: timeZoneSchema,
			}),
		)
		.handler(async ({ context, input }) => {
			const { projectId } = input;
			const here = (await context.space.listProjects()).some(
				(project) => project.id === projectId,
			);
			return context.engine.dashboard.readFlowChanges(context.actor, {
				spaceId: context.spaceId,
				projectId,
				name: input.flowName,
				nights: input.nights,
				now: now(),
				timeZone: input.timeZone,
				notes: here
					? await context.knowledge.noteMoments(context.actor, {
							spaceId: context.spaceId,
							projectId,
						})
					: [],
			});
		}),
	spend: protectedProcedure
		.route({
			summary:
				"Computes what the runs of the Space cost, how steady the cost of each flow is, where a change saves money, and what Night Shift's own agents cost.",
		})
		.output(output(spaceSpendSchema))
		.input(z.object({ timeZone: timeZoneSchema }).default({ timeZone: "UTC" }))
		.handler(({ context, input }) =>
			context.engine.dashboard.readSpaceSpend(context.actor, {
				spaceId: context.spaceId,
				now: now(),
				timeZone: input.timeZone,
			}),
		),
};
