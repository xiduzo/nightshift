import { z } from "zod";

import { output } from "../output";
import { projectProcedure } from "../projects";
import { agentSchema, projectInput } from "./access";
import {
	knowledgeFileSchema,
	knowledgeTextSchema,
	knowledgeUseSchema,
} from "./schemas";

const READ_MAX_BYTES = 1024 * 1024;

export const knowledgeFiles = {
	files: projectProcedure(projectInput)
		.route({
			summary: "Lists the files of a project's knowledge in its Space.",
		})
		.output(output(z.array(knowledgeFileSchema)))
		.handler(
			async ({ context, input }) =>
				(await context.knowledge.listing(input.projectId)).files,
		),
	read: projectProcedure(
		projectInput.extend({
			path: z.string().min(1).max(1000),
			maxBytes: z.number().int().min(1).max(READ_MAX_BYTES).optional(),
			from: z
				.object({
					section: z.string().trim().min(1).max(500).optional(),
					line: z.number().int().min(1).optional(),
					page: z.number().int().min(1).optional(),
				})
				.optional(),
			agent: agentSchema,
		}),
	)
		.route({
			summary:
				"Reads one file of a project's knowledge, by its path in the knowledge.",
		})
		.output(output(knowledgeTextSchema.nullable()))
		.handler(({ context, input }) =>
			context.knowledge.read(input.projectId, input.path, {
				maxBytes: input.maxBytes ?? READ_MAX_BYTES,
				...(input.from ? { from: input.from } : {}),
				...(input.agent ? { agent: true } : {}),
			}),
		),
	use: projectProcedure(projectInput)
		.route({
			summary:
				"Says how often agents found and read each file of a project's knowledge, when a run last used it, and which files no run used lately.",
		})
		.output(output(knowledgeUseSchema))
		.handler(({ context }) =>
			context.knowledge.use(context.actor, context.project),
		),
};
