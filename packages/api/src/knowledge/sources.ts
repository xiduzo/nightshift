import {
	flowNameSchema,
	knowledgeSourceSchema,
	pageReaderSettingSchema,
} from "@nightshift/flows";
import { isTimeZone } from "@nightshift/time";
import { z } from "zod";

import { flowIssueSchema } from "../flows";
import { output } from "../output";
import { runSummarySchema } from "../runs";
import { knowledgeProcedure, projectInput, rightsOf } from "./access";
import { linkLookSchema } from "./schemas";

const timeZoneSchema = z.string().refine(isTimeZone, {
	message: "Choose a time zone such as Europe/Amsterdam.",
});

export const knowledgeSources = {
	saveSource: knowledgeProcedure(
		projectInput.extend({
			name: flowNameSchema.optional(),
			source: knowledgeSourceSchema,
			keepUpToDate: z
				.object({ cron: z.string().trim().min(1) })
				.nullable()
				.optional(),
			timeZone: timeZoneSchema.optional(),
		}),
	)
		.route({
			summary:
				"Adds a source to a project's knowledge, or changes one: a flow that calls a knowledge kit, and its schedule.",
		})
		.output(
			output(z.object({ name: z.string(), issues: z.array(flowIssueSchema) })),
		)
		.handler(({ context, input }) => {
			const { projectId, ...source } = input;
			return context.knowledge.sources(context.space).save(context.actor, {
				...source,
				spaceId: context.spaceId,
				projectId,
				may: rightsOf(context),
			});
		}),
	removeSource: knowledgeProcedure(
		projectInput.extend({ name: flowNameSchema, removeFiles: z.boolean() }),
	)
		.route({
			summary:
				"Removes a source from a project's knowledge: its flow, its schedules and, if asked, its files.",
		})
		.output(output(z.object({ removedFiles: z.number() })))
		.handler(({ context, input }) =>
			context.knowledge.sources(context.space).remove(context.actor, {
				spaceId: context.spaceId,
				projectId: input.projectId,
				name: input.name,
				files: input.removeFiles,
				may: rightsOf(context),
			}),
		),
	syncSource: knowledgeProcedure(projectInput.extend({ name: flowNameSchema }))
		.route({
			summary:
				"Syncs a knowledge source now: starts a run of its flow where its schedule runs it.",
		})
		.output(output(runSummarySchema))
		.handler(({ context, input }) =>
			context.knowledge.sources(context.space).sync(context.actor, {
				spaceId: context.spaceId,
				projectId: input.projectId,
				name: input.name,
				startedBy: context.session.user.id,
			}),
		),
	setReader: knowledgeProcedure(
		projectInput.extend({ reader: pageReaderSettingSchema }),
	)
		.route({
			summary:
				"Chooses the page reader that reads web pages for a project's knowledge, on every computer of its Space.",
		})
		.output(output(pageReaderSettingSchema))
		.handler(({ context, input }) =>
			context.knowledge.setReader(context.actor, {
				spaceId: context.spaceId,
				projectId: input.projectId,
				setting: input.reader,
			}),
		),
	look: knowledgeProcedure(
		projectInput.extend({
			urls: z.array(z.string().trim().min(1).max(2000)).min(1).max(20),
		}),
	)
		.route({
			summary:
				"Takes a quick look at web links for a project's knowledge: what each one is, its title, and how many pages share its folder.",
		})
		.output(output(z.array(linkLookSchema)))
		.handler(({ context, input }) =>
			context.knowledge.look(context.actor, {
				spaceId: context.spaceId,
				projectId: input.projectId,
				urls: input.urls,
			}),
		),
};
