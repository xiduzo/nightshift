import { z } from "zod";

import { output } from "../output";
import { projectProcedure } from "../projects";
import { knowledgeProcedure, projectInput } from "./access";
import { knowledgeEvaluationSchema, knowledgeQuestionsSchema } from "./schemas";

export const knowledgeQuestions = {
	questions: projectProcedure(
		projectInput.extend({
			limit: z.number().int().min(1).max(200).optional(),
		}),
	)
		.route({
			summary:
				"Lists the questions agents asked a project's knowledge, what they found, and the project's question set.",
		})
		.output(output(knowledgeQuestionsSchema))
		.handler(({ context, input }) =>
			context.knowledge.questions(context.actor, {
				...context.project,
				...(input.limit !== undefined ? { limit: input.limit } : {}),
			}),
		),
	markQuestion: knowledgeProcedure(
		projectInput.extend({
			query: z.string().trim().min(1).max(1000),
			answers: z.array(z.string().min(1).max(1000)).max(20),
		}),
	)
		.route({
			summary:
				"Marks the files that answer a question agents asked, for the project's question set. No files takes the question out.",
		})
		.output(output(knowledgeQuestionsSchema.shape.set))
		.handler(({ context, input }) =>
			context.knowledge.markQuestion(context.actor, {
				spaceId: context.spaceId,
				projectId: input.projectId,
				query: input.query,
				answers: input.answers,
				by: context.session.user.id,
			}),
		),
	evaluate: projectProcedure(projectInput)
		.route({
			summary:
				"Runs a project's question set against knowledge search by words, by meaning and both, and reports recall at 5.",
		})
		.output(output(knowledgeEvaluationSchema))
		.handler(({ context }) =>
			context.knowledge.evaluate(context.actor, context.project),
		),
};
