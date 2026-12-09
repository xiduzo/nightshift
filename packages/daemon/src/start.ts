import { createDaemon, type Daemon, type DaemonOptions } from "./daemon";
import {
	answersAt,
	type HeldListener,
	holdRequests,
	serveDaemon,
} from "./http";
import { type DaemonEnv, notifySystemd } from "./runtime";
import type { SocketData } from "./sync";

export type StartOptions = DaemonOptions & {
	env: DaemonEnv | Promise<DaemonEnv>;
	port: number;
	tlsPort?: number;
	oneListener?: boolean;
	holdEarly?: boolean;
	web?: (request: Request) => Promise<Response | null>;
};

export type RunningDaemon = Daemon & { servers: Bun.Server<SocketData>[] };

export async function startDaemon(
	options: StartOptions,
): Promise<RunningDaemon> {
	const env = Promise.resolve(options.env);
	let held: HeldListener | undefined;
	try {
		held = options.holdEarly ? holdRequests(options.port) : undefined;
	} catch (error) {
		await env.catch(() => undefined);
		throw error;
	}
	let daemon: Daemon;
	try {
		daemon = await createDaemon(await env, {
			port: options.port,
			piAcp: options.piAcp,
			migrationsFolder: options.migrationsFolder,
			desktop: options.desktop,
		});
	} catch (error) {
		held?.refuse();
		held?.stop();
		throw error;
	}
	const { web } = options;
	let servers: Bun.Server<SocketData>[];
	try {
		servers = serveDaemon(daemon, {
			port: options.port,
			tlsPort: options.tlsPort,
			oneListener: options.oneListener,
			...(held ? { held } : {}),
			...(web
				? {
						fetch: async (request, server) =>
							(await web(request)) ?? daemon.fetch(request, server),
					}
				: {}),
		});
	} catch (error) {
		await daemon.stop();
		throw error;
	}
	for (const server of servers) {
		console.log(`Night Shift answers at ${answersAt(server)}`);
	}
	notifySystemd();
	console.log(`Data folder: ${daemon.info.dataDir}`);
	return {
		...daemon,
		servers,
		stop: async () => {
			for (const server of servers) server.stop(true);
			await daemon.stop();
		},
	};
}
