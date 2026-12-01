import { z } from "zod";

import { output } from "../output";
import { projectProcedure } from "../projects";
import { projectInput, rightsOf } from "./access";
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
		.handler(
			async ({ context }): Promise<KnowledgePage> => ({
				...(await context.knowledge.sources(context.space).list(context.actor, {
					...context.project,
					may: rightsOf(context),
				})),
				notesPerStep: context.knowledge.notesPerStep,
			}),
		),
	review: projectProcedure(projectInput)
		.route({
			summary:
				"Lists what waits for a person on a project's Knowledge page, in the order to meet it.",
		})
		.output(output(z.array(reviewTaskSchema)))
		.handler(({ context }) =>
			context.knowledge.review(context.actor, {
				...context.project,
				space: context.space,
			}),
		),
};
