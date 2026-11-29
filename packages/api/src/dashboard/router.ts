import { wireSpaces } from "@nightshift/auth";
import { now } from "@nightshift/time";
import { z } from "zod";
import { output } from "../output";
import { protectedProcedure } from "../procedures";
import { flowChangesSchema } from "./changes-schemas";
import { nightRangeSchema, timeZoneSchema } from "./measure-schemas";
import { spaceSpendSchema } from "./spend-schemas";
import { dashboardSummarySchema } from "./summary-schemas";

/**
 * The dashboard's numbers, computed from the runs here, so the web app and
 * the phone show the same ones without loading every run.
 */
export const dashboard = {
	/**
	 * Over the session's Space, over one project in it (`projectId`), or over
	 * every Space the Person is in (`everySpace`). One project is in one
	 * Space, so `everySpace` does nothing with `projectId`.
	 */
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
	/**
	 * Before and after for one flow of a project over the last `nights`
	 * days: the effect of its last change, the days against the days
	 * before, the kept notes that reached the flow in those days, and the
	 * next changes to try.
	 */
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
			// The kept notes of a project of this Space only: the knowledge
			// checks no Space itself.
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
				notes: here ? await context.knowledge.noteMoments({ projectId }) : [],
			});
		}),
	/** The Spend page of the session's Space. */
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
