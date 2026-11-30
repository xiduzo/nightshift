import {
	connectionInputSchema,
	customAgentOf,
	HARNESS_BIN,
} from "@nightshift/engine/settings";
import {
	customHarnessSchema,
	harnessNameSchema,
	isCustomHarness,
	secretNameSchema,
} from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";
import { ORPCError } from "@orpc/server";
import { z } from "zod";

import { output } from "../output";
import { ownerProcedure } from "../procedures";
import {
	cliCheckSchema,
	connectionListSchema,
	connectionSchema,
	mcpTestResultSchema,
	mcpToolsSchema,
	secretScopeSchema,
} from "./schemas";

const checkTarget = z.enum(harnessNameSchema.options);

export const connections = {
	list: ownerProcedure
		.route({
			summary:
				"Lists the connections (MCP servers) and secrets of this computer, with what uses them.",
		})
		.output(output(connectionListSchema))
		.handler(({ context }) =>
			context.configUse.connections({
				spaceId: context.spaceId,
				actor: context.actor,
			}),
		),
	check: ownerProcedure
		.route({
			summary:
				"Checks the CLI of a harness or a custom agent: where it is, its version and its login.",
		})
		.output(output(cliCheckSchema))
		.input(z.object({ target: z.union([checkTarget, customHarnessSchema]) }))
		.handler(({ context, input }) => {
			const values = context.settings.current();
			if (isCustomHarness(input.target)) {
				const agent = customAgentOf(values.customAgents, input.target);
				if (!agent) {
					throw new Refusal(
						"not-found",
						"This custom agent was removed. Add it again.",
					);
				}
				return context.checks.customAgent(agent.command, agent.label);
			}
			return context.checks.harness(
				input.target,
				values[HARNESS_BIN[input.target]],
			);
		}),
	save: ownerProcedure
		.route({ summary: "Adds a connection, or changes or renames one." })
		.output(output(connectionSchema))
		.input(
			connectionInputSchema.extend({
				previousName: z.string().optional(),
			}),
		)
		.handler(({ context, input }) => {
			const { previousName, ...connection } = input;
			return context.deviceConfig.saveConnection(context.actor, {
				connection,
				previousName,
			});
		}),
	remove: ownerProcedure
		.route({
			summary:
				"Removes a connection, and takes it off the profiles that name it.",
		})
		.output(output(z.void()))
		.input(z.object({ name: z.string() }))
		.handler(({ context, input }) =>
			context.deviceConfig.removeConnection(context.actor, {
				name: input.name,
			}),
		),
	test: ownerProcedure
		.route({
			summary:
				"Connects to an MCP server, saved or a draft, and lists its tools.",
		})
		.output(output(mcpTestResultSchema))
		.input(
			z.union([
				z.object({ name: z.string() }),
				z.object({ server: connectionInputSchema.shape.server }),
			]),
		)
		.handler(async ({ context, input }) => {
			const { expansion, values } =
				await context.deviceConfig.expandConnectionForTest(input);
			if (!expansion.ok) {
				return {
					ok: false,
					server: null,
					tools: [],
					error: expansion.message,
					ms: 0,
				};
			}
			const [config] = Object.values(expansion.servers);
			if (!config) {
				throw new ORPCError("BAD_REQUEST", {
					message:
						"This connection names no server. Add one, then test it again.",
				});
			}
			return context.checks.mcp(config, values);
		}),
	setSecret: ownerProcedure
		.route({
			summary:
				"Saves a secret on this computer, or as a Personal secret of its owner.",
		})
		.output(output(z.void()))
		.input(
			z.object({
				name: secretNameSchema,
				value: z.string().min(1),
				scope: secretScopeSchema.optional(),
			}),
		)
		.handler(({ context, input }) =>
			context.deviceConfig.saveSecret(context.actor, {
				name: input.name,
				value: input.value,
				scope: input.scope,
			}),
		),
	removeSecret: ownerProcedure
		.route({
			summary:
				"Removes a secret from this computer, or a Personal secret of its owner.",
		})
		.output(output(z.void()))
		.input(
			z.object({
				name: secretNameSchema,
				scope: secretScopeSchema.optional(),
			}),
		)
		.handler(({ context, input }) =>
			context.deviceConfig.removeSecret(context.actor, {
				name: input.name,
				scope: input.scope,
			}),
		),
	moveSecret: ownerProcedure
		.route({
			summary:
				"Moves a saved secret between this computer and its owner's Personal secrets.",
		})
		.output(output(z.void()))
		.input(z.object({ name: secretNameSchema, to: secretScopeSchema }))
		.handler(({ context, input }) =>
			context.deviceConfig.moveSecret(context.actor, {
				name: input.name,
				to: input.to,
			}),
		),
	tools: ownerProcedure
		.route({
			summary:
				"Lists the tools of a saved connection, with their input schemas.",
		})
		.output(output(mcpToolsSchema))
		.input(z.object({ name: z.string() }))
		.handler(async ({ context, input }) => {
			const { expansion, values } =
				await context.deviceConfig.expandConnectionForTest(input);
			if (!expansion.ok) {
				return { ok: false, tools: [], error: expansion.message };
			}
			const [config] = Object.values(expansion.servers);
			if (!config) {
				throw new ORPCError("BAD_REQUEST", {
					message: "This connection names no server. Add one first.",
				});
			}
			const result = await context.checks.mcp(config, values);
			return { ok: result.ok, tools: result.tools, error: result.error };
		}),
};
