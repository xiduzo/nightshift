import { cliToolInputSchema } from "@nightshift/engine/settings";
import { z } from "zod";

import { output } from "../output";
import { ownerProcedure } from "../procedures";
import {
	cliToolCheckSchema,
	cliToolListSchema,
	cliToolSchema,
	signInResultSchema,
} from "./schemas";

export const cliTools = {
	list: ownerProcedure
		.route({
			summary:
				"Lists the CLI tools the agents may run, with the flows and profiles that name each.",
		})
		.output(output(cliToolListSchema))
		.handler(({ context }) =>
			context.configUse.cliTools({
				spaceId: context.spaceId,
				actor: context.actor,
			}),
		),
	programs: ownerProcedure
		.route({ summary: "Lists the programs this computer can run by name." })
		.output(output(z.array(z.string())))
		.handler(({ context }) => context.checks.programs()),
	check: ownerProcedure
		.route({
			summary:
				"Checks a program: where it is, its version and the help the agents read. A CLI tool's name checks the program it runs.",
		})
		.output(output(cliToolCheckSchema))
		.input(z.object({ name: cliToolInputSchema.shape.name }))
		.handler(({ context, input }) =>
			context.checks.cli(context.cliTools.program(input.name)),
		),
	save: ownerProcedure
		.route({
			summary:
				"Adds a CLI tool, or changes its program, description, login or git host.",
		})
		.output(output(cliToolSchema))
		.input(cliToolInputSchema)
		.handler(({ context, input }) =>
			context.deviceConfig.saveCliTool(context.actor, input),
		),
	signIn: ownerProcedure
		.route({
			summary:
				"Signs a CLI tool's login in: runs its sign-in command in the tool's own folder. The output shows secret values as •••.",
		})
		.output(output(signInResultSchema))
		.input(z.object({ name: cliToolInputSchema.shape.name }))
		.handler(({ context, input }) => context.toolLaunchers.signIn(input.name)),
	remove: ownerProcedure
		.route({
			summary:
				"Removes a CLI tool and its login's folder, and takes it off the profiles that name it.",
		})
		.output(output(z.void()))
		.input(z.object({ name: z.string() }))
		.handler(async ({ context, input }) => {
			await context.deviceConfig.removeCliTool(context.actor, {
				name: input.name,
			});
			await context.toolLaunchers.forget(input.name);
		}),
};
