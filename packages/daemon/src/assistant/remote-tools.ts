import {
	answerTools,
	terminalResources,
	terminalTools,
} from "@nightshift/agents";
import { appRouter } from "@nightshift/api";
import type { Context as ApiContext } from "@nightshift/api/context";
import { createRouterClient } from "@orpc/server";
import { TERMINAL_INSTRUCTIONS, terminalPort } from "./terminal-port";

export type AnswerMcp = (
	request: Request,
	context: ApiContext,
) => Promise<Response>;

export function remoteTools(options: { ui: string }): AnswerMcp {
	return (request, context) => {
		const port = terminalPort(createRouterClient(appRouter, { context }), {
			ui: options.ui,
		});
		const scope = { project: null, folder: null };
		return answerTools(
			terminalTools(port, scope),
			{
				name: "nightshift",
				version: "1",
				instructions: TERMINAL_INSTRUCTIONS,
				resources: terminalResources(port, scope),
			},
			request,
		);
	};
}
