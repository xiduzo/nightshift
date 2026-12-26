import {
	answerTools,
	terminalResources,
	terminalTools,
} from "@nightshift/agents";
import { type AppRouterClient, appRouter } from "@nightshift/api";
import type { Context as ApiContext } from "@nightshift/api/context";
import { createRouterClient, type Router } from "@orpc/server";
import { TERMINAL_INSTRUCTIONS, terminalPort } from "./terminal-port";

export type AnswerMcp = (
	request: Request,
	context: ApiContext,
) => Promise<Response>;

// biome-ignore lint/suspicious/noExplicitAny: a stated context saves the type checker 17 s, and the contract stays open.
const router: Router<any, ApiContext> = appRouter;

export function remoteTools(options: { ui: string }): AnswerMcp {
	return (request, context) => {
		const client = createRouterClient(router, { context }) as AppRouterClient;
		const port = terminalPort(client, { ui: options.ui });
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
