import {
	serveTools,
	terminalResources,
	terminalTools,
} from "@nightshift/agents";
import { TERMINAL_INSTRUCTIONS, terminalPort } from "@nightshift/daemon";

import { projectArgument, readArgs, required } from "./args";
import { command, defaultDaemonUrl, rpcClient } from "./command";

export type McpOptions = {
	daemon: string;
	ui: string;
	project: string | null;
	folder: string;
};

export function mcpOptions(
	argv: string[],
	env: Record<string, string | undefined>,
	cwd: string,
): McpOptions {
	let daemon = defaultDaemonUrl(env);
	let ui: string | null = env.NIGHTSHIFT_UI_URL ?? null;
	let project: string | null = null;
	readArgs(argv, {
		values: {
			"--daemon": required((value) => {
				daemon = value;
			}),
			"--ui": required((value) => {
				ui = value;
			}),
			"--project": required((value) => {
				project = projectArgument(cwd, value);
			}),
		},
	});
	const base = (url: string) => url.replace(/\/+$/, "");
	return {
		daemon: base(daemon),
		ui: base(ui ?? daemon),
		project,
		folder: cwd,
	};
}

export const mcpCommand = command({
	name: "mcp",
	help: `  nightshift mcp [--project <project>]     Serve the flow tools to an agent in a terminal
                                            (MCP on stdio). Night Shift must run here.
                                            Claude Code: claude mcp add nightshift -- nightshift mcp`,
	usage: (program) =>
		`Usage: ${program} [--project <id, name or folder>] [--daemon <address>] [--ui <address>]\nServes Night Shift's flow and run tools to an agent in a terminal, over MCP on stdio.\nAdd it to Claude Code: claude mcp add nightshift -- ${program}`,
	usageOn: "stderr",
	options: (argv) => mcpOptions(argv, process.env, process.cwd()),
	run: async (options) => {
		const port = terminalPort(rpcClient(options.daemon), options);
		const scope = { project: options.project, folder: options.folder };
		await serveTools(terminalTools(port, scope), {
			name: "nightshift",
			version: "1",
			instructions: TERMINAL_INSTRUCTIONS,
			resources: terminalResources(port, scope),
		});
	},
});
