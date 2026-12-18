import { wireSpaces } from "@nightshift/auth";
import type { ProfileEnergyRead, RunEnergyRead } from "@nightshift/engine";
import { now } from "@nightshift/time";
import { z } from "zod";
import { exact, output } from "../output";
import { protectedProcedure } from "../procedures";
import { flowChangesSchema } from "./changes-schemas";
import { energyPositionSchema } from "./flow-health-schemas";
import { runForecastSchema } from "./forecast-schemas";
import { dayRangeSchema, timeZoneSchema } from "./measure-schemas";
import { flowRoutesSchema } from "./routes-schemas";
import { spaceSpendSchema } from "./spend-schemas";
import { dashboardSummarySchema } from "./summary-schemas";

export const dashboard = {
	profileEnergy: protectedProcedure
		.route({
			summary:
				"Compares the profiles that a node of a flow ran on with its current profile, and gives a leaf to each that used less energy on the step and did as well.",
		})
		.output(
			output(
				exact<ProfileEnergyRead>()(
					z.array(
						z.object({
							profile: z.string(),
							leaf: z
								.object({
									saves: z.number(),
									good: z.number(),
									runs: z.number(),
								})
								.nullable(),
						}),
					),
				),
			),
		)
		.input(
			z.object({
				projectId: z.string(),
				flowName: z.string(),
				nodeId: z.string(),
				profile: z.string(),
			}),
		)
		.handler(({ context, input }) =>
			context.engine.dashboard.readProfileEnergy(context.actor, {
				spaceId: context.spaceId,
				...input,
			}),
		),
	runEnergy: protectedProcedure
		.route({
			summary:
				"Estimates the energy of one run and compares it with the usual run of its flow.",
		})
		.output(
			output(
				exact<RunEnergyRead>()(
					z
						.object({
							wh: z.number(),
							measuredWh: z.number(),
							modelsWh: z.number(),
							position: energyPositionSchema.nullable(),
							usual: z.number().nullable(),
							runs: z.number(),
							needs: z.number(),
						})
						.nullable(),
				),
			),
		)
		.input(z.object({ runId: z.string() }))
		.handler(({ context, input }) =>
			context.engine.dashboard.readRunEnergy(context.actor, {
				spaceId: context.spaceId,
				runId: input.runId,
			}),
		),
	flowRoutes: protectedProcedure
		.route({
			summary:
				"Counts how the last runs of one flow went: each line and station they took, what they cost, how long they took and how they ended.",
		})
		.output(output(flowRoutesSchema))
		.input(
			z.object({
				projectId: z.string(),
				flowName: z.string().min(1),
				timeZone: timeZoneSchema,
			}),
		)
		.handler(({ context, input }) =>
			context.engine.dashboard.readFlowRoutes(context.actor, {
				spaceId: context.spaceId,
				projectId: input.projectId,
				name: input.flowName,
				timeZone: input.timeZone,
			}),
		),
	runForecast: protectedProcedure
		.route({
			summary:
				"Estimates when a running run is ready and the routes ahead, from the earlier runs of its flow.",
		})
		.output(output(runForecastSchema.nullable()))
		.input(z.object({ runId: z.string() }))
		.handler(({ context, input }) =>
			context.engine.dashboard.readRunForecast(context.actor, {
				spaceId: context.spaceId,
				runId: input.runId,
			}),
		),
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
				range: dayRangeSchema,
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
				range: input.range,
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
