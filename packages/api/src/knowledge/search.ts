import { z } from "zod";

import { output } from "../output";
import { projectProcedure } from "../projects";
import { agentSchema, knowledgeProcedure, projectInput } from "./access";
import { knowledgeHitSchema, knowledgeMeaningSchema } from "./schemas";

export const knowledgeSearch = {
	search: projectProcedure(
		projectInput.extend({
			query: z.string().max(1000),
			limit: z.number().int().min(1).max(50).optional(),
			agent: agentSchema,
		}),
	)
		.route({
			summary:
				"Searches the files of a project's knowledge on this computer by keyword, and by meaning when it can, best match first.",
		})
		.output(output(z.array(knowledgeHitSchema)))
		.handler(({ context, input }) =>
			context.knowledge.search(input.projectId, input.query, {
				...(input.limit !== undefined ? { limit: input.limit } : {}),
				...(input.agent ? { agent: true } : {}),
			}),
		),
	meaning: projectProcedure(projectInput)
		.route({
			summary:
				"Says whether knowledge search finds by meaning on this computer, and how far its preparation is.",
		})
		.output(output(knowledgeMeaningSchema))
		.handler(({ context, input }) =>
			context.knowledge.meaning(input.projectId),
		),
	setMeaning: knowledgeProcedure(projectInput.extend({ on: z.boolean() }))
		.route({
			summary:
				"Turns knowledge search by meaning on or off for a project, on every computer of its Space.",
		})
		.output(output(knowledgeMeaningSchema))
		.handler(({ context, input }) =>
			context.knowledge.setMeaning(context.actor, {
				spaceId: context.spaceId,
				projectId: input.projectId,
				on: input.on,
			}),
		),
};
