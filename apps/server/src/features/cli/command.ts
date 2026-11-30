import type { AppRouterClient } from "@nightshift/api";
import { DEFAULT_PORT } from "@nightshift/daemon";
import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";

export type Command = {
	name: string;
	help: string | null;
	run(argv: string[], program: string): Promise<void>;
};

type Definition<Options> = {
	name: string;
	help: string | null;
	usage(program: string): string;
	usageOn?: "stderr";
	asksUsage?(argv: readonly string[]): boolean;
	options(argv: string[]): Options;
	run(options: Options, program: string): Promise<number | undefined>;
};

export function command<Options>(definition: Definition<Options>): Command {
	const read = (argv: string[], program: string): Options => {
		try {
			return definition.options(argv);
		} catch (error) {
			const { message } = error as Error;
			const usage = definition.usage(program);
			if (message) console.error(`${message}\n\n${usage}`);
			else if (definition.usageOn === "stderr") console.error(usage);
			else console.log(usage);
			process.exit(2);
		}
	};
	return {
		name: definition.name,
		help: definition.help,
		async run(argv, program) {
			if (definition.asksUsage?.(argv)) {
				console.log(definition.usage(program));
				return;
			}
			const code = await definition.run(read(argv, program), program);
			if (code !== undefined) process.exitCode = code;
		},
	};
}

export function daemonCommand<Options extends { daemon: string }>(
	definition: Omit<Definition<Options>, "run"> & {
		run(client: AppRouterClient, options: Options): Promise<number | undefined>;
	},
): Command {
	return command({
		...definition,
		run: async (options) => {
			const client = await daemonClient(options.daemon);
			try {
				return await definition.run(client, options);
			} catch (error) {
				console.error(error instanceof Error ? error.message : error);
				process.exit(1);
			}
		},
	});
}

export function defaultDaemonUrl(
	env: Record<string, string | undefined> = process.env,
): string {
	return (
		env.NIGHTSHIFT_DAEMON_URL ?? `http://localhost:${env.PORT || DEFAULT_PORT}`
	);
}

export function rpcClient(daemon: string): AppRouterClient {
	return createORPCClient(
		new RPCLink({ url: `${daemon.replace(/\/$/, "")}/rpc` }),
	);
}

async function daemonClient(daemon: string): Promise<AppRouterClient> {
	const client = rpcClient(daemon);
	try {
		await client.healthCheck();
	} catch {
		console.error(
			`Night Shift does not run on this computer (${daemon}). Start it first.`,
		);
		process.exit(1);
	}
	return client;
}

export function agrees(
	yes: boolean,
	{ question, needsYes }: { question: string; needsYes: string },
): boolean {
	if (yes) return true;
	if (!process.stdin.isTTY) {
		console.error(needsYes);
		process.exit(2);
	}
	return confirm(question);
}
