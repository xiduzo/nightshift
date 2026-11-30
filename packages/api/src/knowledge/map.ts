import { z } from "zod";

import { output } from "../output";
import { projectProcedure } from "../projects";
import { knowledgeProcedure, projectInput } from "./access";
import { knowledgeMapSchema } from "./schemas";

export const knowledgeMap = {
	graph: projectProcedure(projectInput)
		.route({
			summary:
				"Gives the Map of a project's knowledge: its files, their topics, the files close in meaning, the questions that found them and the learnings that wait.",
		})
		.output(output(knowledgeMapSchema))
		.handler(({ context, input }) =>
			context.knowledge.map({ projectId: input.projectId }),
		),
	markNotTopic: knowledgeProcedure(
		projectInput.extend({
			word: z.string().trim().min(1).max(200),
			notTopic: z.boolean(),
		}),
	)
		.route({
			summary:
				"Marks a word as not a topic on a project's Map, or puts it back.",
		})
		.output(output(knowledgeMapSchema.shape.notTopics))
		.handler(({ context, input }) =>
			context.knowledge.markNotTopic(context.actor, {
				spaceId: context.spaceId,
				projectId: input.projectId,
				word: input.word,
				notTopic: input.notTopic,
				by: context.session.user.id,
			}),
		),
};
