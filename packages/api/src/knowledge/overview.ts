import { z } from "zod";

import { output } from "../output";
import { projectProcedure } from "../projects";
import { MAY, projectInput, rightsOf } from "./access";
import {
	type KnowledgePage,
	knowledgeSchema,
	reviewTaskSchema,
} from "./schemas";

export const knowledgeOverview = {
	get: projectProcedure(projectInput)
		.route({
			summary:
				"Lists the files of a project's knowledge in its Space, and the flows of the project that fill it.",
		})
		.output(output(knowledgeSchema))
		.handler(async ({ context, input }): Promise<KnowledgePage> => {
			const [save, remove, startRuns] = await Promise.all([
				context.access.can(MAY.save),
				context.access.can(MAY.remove),
				context.access.can(MAY.changeKnowledge),
			]);
			const can = { save, remove, startRuns, ...rightsOf(context) };
			const view = await context.knowledge
				.sources(context.space)
				.list({ projectId: input.projectId, can });
			return { ...view, can, notesPerStep: context.knowledge.notesPerStep };
		}),
	review: projectProcedure(projectInput)
		.route({
			summary:
				"Lists what waits for a person on a project's Knowledge page, in the order to meet it.",
		})
		.output(output(z.array(reviewTaskSchema)))
		.handler(({ context, input }) =>
			context.knowledge.review({
				projectId: input.projectId,
				space: context.space,
			}),
		),
};
