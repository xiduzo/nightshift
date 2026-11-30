import { ROLE_REFUSAL, RoleRefusal } from "@nightshift/auth";
import { SpaceNotFound } from "@nightshift/engine";
import { flowNameSchema, flowSchema, nameSchema } from "@nightshift/flows";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { output } from "../output";
import { ownerOnly, protectedProcedure, refusalError } from "../procedures";
import { agentChoices, agentChoicesSchema } from "./agent-choices";
import {
	flowExportSchema,
	flowIssueSchema,
	flowListItemSchema,
	flowNoticeSchema,
	flowRevisionItemSchema,
	flowRevisionViewSchema,
	keptValueSchema,
	loadedFlowSchema,
	nodeMemorySchema,
	savedFlowSchema,
} from "./schemas";

const flowRef = z.object({ projectId: z.string(), name: flowNameSchema });

const MAX_FLOW_JSON = 5_000_000;

const flowRoleProcedure = protectedProcedure.use(async ({ next }) => {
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

const ownerRoleProcedure = flowRoleProcedure.use(ownerOnly);

export const flows = {
	list: protectedProcedure
		.route({
			summary:
				"Lists the flows of a project, with their node and error counts.",
		})
		.output(output(z.array(flowListItemSchema)))
		.input(z.object({ projectId: z.string() }))
		.handler(({ context, input }) => context.space.flows.list(input.projectId)),
	get: protectedProcedure
		.route({ summary: "Reads one flow of a project, with its problems." })
		.output(output(loadedFlowSchema))
		.input(flowRef)
		.handler(({ context, input }) =>
			context.space.flows.get(input.projectId, input.name),
		),
	map: protectedProcedure
		.route({
			summary:
				"Reads every flow of a project by name: its flow, or null when it is not valid.",
		})
		.output(output(z.record(z.string(), flowSchema.nullable())))
		.input(z.object({ projectId: z.string() }))
		.handler(({ context, input }) => context.space.flows.map(input.projectId)),
	save: flowRoleProcedure
		.route({
			summary:
				"Saves a flow, also with errors, as a new revision, and returns its problems.",
		})
		.output(output(z.array(flowIssueSchema)))
		.input(flowRef.extend({ flow: flowSchema }))
		.handler(({ context, input }) =>
			context.space.flows.save(input.projectId, input.name, input.flow),
		),
	kept: protectedProcedure
		.route({
			summary:
				"Lists the values a flow's kept variables carry from one run to the next on this computer.",
		})
		.output(output(z.array(keptValueSchema)))
		.input(flowRef)
		.handler(({ context, input }) =>
			context.space.listKeptValues(input.projectId, input.name),
		),
	resetKept: ownerRoleProcedure
		.route({
			summary:
				"Forgets the kept value of one variable of a flow: its next run starts from the initial value.",
		})
		.output(output(z.void()))
		.input(flowRef.extend({ variable: nameSchema }))
		.handler(({ context, input }) =>
			context.space.resetKeptValue(input.projectId, input.name, input.variable),
		),
	memory: protectedProcedure
		.route({
			summary:
				"Lists what the Since last run nodes of a flow remember between runs on this computer, per node and scope. A node inside a Subflow node has a path such as `read/fresh`.",
		})
		.output(output(z.array(nodeMemorySchema)))
		.input(flowRef)
		.handler(({ context, input }) =>
			context.space.listNodeMemory(input.projectId, input.name),
		),
	forgetMemory: ownerRoleProcedure
		.route({
			summary:
				"Forgets what a Since last run node of a flow saw, in every scope or in one: its next run is a first run. A Subflow node forgets what every node inside it saw.",
		})
		.output(output(z.void()))
		.input(
			flowRef.extend({
				node: z.string().min(1).max(1000),
				scope: z.string().max(1000).optional(),
			}),
		)
		.handler(({ context, input }) =>
			context.space.forgetNodeMemory(
				input.projectId,
				input.name,
				input.node,
				input.scope,
			),
		),
	notices: protectedProcedure
		.route({
			summary: "Lists the notices of a project's flows.",
		})
		.output(output(z.array(flowNoticeSchema)))
		.input(z.object({ projectId: z.string() }))
		.handler(({ context, input }) =>
			context.space.flows.notices(input.projectId),
		),
	dismissNotice: ownerRoleProcedure
		.route({ summary: "Removes a notice of a project's flows." })
		.output(output(z.void()))
		.input(z.object({ projectId: z.string(), id: z.string() }))
		.handler(({ context, input }) =>
			context.space.flows.dismissNotice(input.projectId, input.id),
		),
	remove: flowRoleProcedure
		.route({
			summary: "Removes a flow from the project. Its revisions stay.",
		})
		.output(output(z.void()))
		.input(flowRef)
		.handler(({ context, input }) =>
			context.space.flows.remove(input.projectId, input.name),
		),
	revisions: protectedProcedure
		.route({
			summary:
				"Lists the revisions of a flow, newest first: who saved each, when, on which device, and what it changed.",
		})
		.output(output(z.array(flowRevisionItemSchema)))
		.input(flowRef)
		.handler(({ context, input }) =>
			context.space.flows.revisions(input.projectId, input.name),
		),
	revision: protectedProcedure
		.route({
			summary:
				"Reads one revision of a flow and what changes from another revision, or from the flow as it is now, to it.",
		})
		.output(output(flowRevisionViewSchema))
		.input(
			flowRef.extend({
				revisionId: z.string(),
				against: z.string().optional(),
			}),
		)
		.handler(({ context, input }) =>
			context.space.flows.revision(
				input.projectId,
				input.name,
				input.revisionId,
				input.against,
			),
		),
	restore: flowRoleProcedure
		.route({
			summary:
				"Saves a revision of a flow as the flow now, as a new revision, and returns its problems.",
		})
		.output(output(z.array(flowIssueSchema)))
		.input(flowRef.extend({ revisionId: z.string() }))
		.handler(({ context, input }) =>
			context.space.flows.restore(
				input.projectId,
				input.name,
				input.revisionId,
			),
		),
	export: protectedProcedure
		.route({
			summary: "Gives a flow as a JSON file, to import into another project.",
		})
		.output(output(flowExportSchema))
		.input(flowRef)
		.handler(({ context, input }) =>
			context.space.flows.export(input.projectId, input.name),
		),
	import: flowRoleProcedure
		.route({
			summary:
				"Saves the flow of a JSON file as a new flow of the project, with a suffix when the name is taken, and returns its name and problems.",
		})
		.output(output(savedFlowSchema))
		.input(
			flowRef.extend({
				json: z.string().max(MAX_FLOW_JSON),
				agents: agentChoicesSchema.optional(),
			}),
		)
		.handler(({ context, input }) =>
			context.space.flows.import(input.projectId, input.name, input.json, {
				agents: agentChoices(context, input.agents),
			}),
		),
	copy: flowRoleProcedure
		.route({
			summary:
				"Copies a flow into a project of this space, without the flows it calls, and returns its name and problems there.",
		})
		.output(output(savedFlowSchema))
		.input(
			flowRef.extend({
				toProjectId: z.string(),
				as: flowNameSchema,
			}),
		)
		.handler(({ context, input }) =>
			context.space.flows.copy(input.projectId, input.name, {
				projectId: input.toProjectId,
				name: input.as,
			}),
		),
};
