import type { PersonActor } from "@nightshift/engine";
import { z } from "zod";

import { output } from "../output";
import { ownerProcedure } from "../procedures";
import { deciderSetupStatusSchema } from "./schemas";

const callerOf = (context: {
	actor: PersonActor;
	fromThisComputer: boolean;
}) => ({
	actor: context.actor,
	here: context.fromThisComputer,
});

export const deciderSetup = {
	status: ownerProcedure
		.route({
			summary:
				"Says which decider new Decision nodes start on, whether Ollama and its model are here, and how a setup goes.",
		})
		.output(output(deciderSetupStatusSchema))
		.handler(({ context }) => context.deciderSetup.status(callerOf(context))),
	installOllama: ownerProcedure
		.route({
			summary:
				"Installs Ollama with Homebrew on this Mac, after the person confirms, then sets up the local decider.",
		})
		.output(output(deciderSetupStatusSchema))
		.handler(({ context }) =>
			context.deciderSetup.installOllama(callerOf(context)),
		),
	useLocal: ownerProcedure
		.route({
			summary:
				"Starts Ollama, downloads the small model, and makes it the decider of new Decision nodes.",
		})
		.output(output(deciderSetupStatusSchema))
		.handler(({ context }) => context.deciderSetup.useLocal(callerOf(context))),
	useTypesafe: ownerProcedure
		.route({
			summary:
				"Saves the TypeSafe key on this computer and makes TypeSafe Jev the decider of new Decision nodes.",
		})
		.input(z.object({ key: z.string().max(1_000).optional() }))
		.output(output(deciderSetupStatusSchema))
		.handler(({ context, input }) =>
			context.deciderSetup.useTypesafe(input.key ?? null, callerOf(context)),
		),
	cancel: ownerProcedure
		.route({
			summary: "Stops the install of Ollama or the download of the model.",
		})
		.output(output(deciderSetupStatusSchema))
		.handler(({ context }) => context.deciderSetup.cancel(callerOf(context))),
};
