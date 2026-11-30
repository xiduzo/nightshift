import type { Permissions } from "@nightshift/auth";
import {
	builtinAgentIdSchema,
	chatRequestSchema,
	explainRequestSchema,
	suggestionRequestSchema,
} from "@nightshift/flows";
import { z } from "zod";

import { stream } from "../output";
import { openedStream, ownerProcedure, streamed } from "../procedures";
import { runProcedure, runSpaceOf } from "../runs";
import {
	builtinCheckSchema,
	builtinStatusSchema,
	chatEventSchema,
	explanationEventSchema,
	suggestionEventSchema,
} from "./schemas";

const MAY_EXPLAIN: Permissions = { run: ["resume"] };

export const assistant = {
	agents: ownerProcedure
		.route({
			summary:
				"Lists Night Shift's own agents with who answers for each on this computer now, or why nothing can.",
		})
		.output(z.array(builtinStatusSchema))
		.handler(({ context }) => context.assistant.agents()),
	check: ownerProcedure
		.route({
			summary:
				"Asks what answers for one of Night Shift's own agents one small question, and says whether it answered and how fast, or what to fix.",
		})
		.input(z.object({ agent: builtinAgentIdSchema }))
		.output(builtinCheckSchema)
		.handler(({ context, input, signal }) =>
			context.assistant.check(
				input.agent,
				signal ?? new AbortController().signal,
			),
		),
	suggest: ownerProcedure
		.route({
			summary:
				"Streams a suggestion for one field of a flow or of one of its nodes: a prompt, output data, variables, outcomes, rules, a command, tool arguments, the description or the inputs.",
		})
		.input(suggestionRequestSchema)
		.output(stream(suggestionEventSchema))
		.handler(
			streamed(({ context, input, signal }) =>
				context.assistant.suggest(input, signal, {
					spaceId: context.spaceId,
					personId: context.session.user.id,
				}),
			),
		),
	chat: ownerProcedure
		.route({
			summary:
				"Streams the answer to one message in a chat about a flow, and maybe a new version of the flow to apply.",
		})
		.input(chatRequestSchema)
		.output(stream(chatEventSchema))
		.handler(
			streamed(({ context, input, signal }) =>
				context.assistant.chat(input, signal, {
					spaceId: context.spaceId,
					personId: context.session.user.id,
				}),
			),
		),
	explain: runProcedure(explainRequestSchema)
		.route({
			summary:
				"Streams one short answer: why a run that stopped early did not finish, and what the person can do.",
		})
		.output(stream(explanationEventSchema))
		.handler(
			openedStream(async ({ context, input, signal }) => {
				const { spaceId } = await runSpaceOf(context, input.runId, MAY_EXPLAIN);
				return context.assistant.explain(input, signal, {
					spaceId,
					personId: context.session.user.id,
				});
			}),
		),
};
