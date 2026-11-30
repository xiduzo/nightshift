import type { SocketData } from "../sync";

export type DaemonServe = {
	hostname: string;
	tls?: { cert: string; key: string };
	fetch(
		request: Request,
		server: Bun.Server<SocketData>,
	): Response | undefined | Promise<Response | undefined>;
	websocket: Bun.WebSocketHandler<SocketData>;
};

export type Listener = { hostname: string; port: number; tls: boolean };

export function listeners(options: {
	hostname: string;
	tls: boolean;
	port: number;
	tlsPort?: number;
	oneListener?: boolean;
}): Listener[] {
	if (!options.tls || options.oneListener) {
		return [
			{ hostname: options.hostname, port: options.port, tls: options.tls },
		];
	}
	return [
		{ hostname: "127.0.0.1", port: options.port, tls: false },
		{
			hostname: options.hostname,
			port: options.tlsPort ?? options.port + 443,
			tls: true,
		},
	];
}

const REQUEST_TIMEOUT_S = 5 * 60;

export class ListenError extends Error {}

export class PortTakenError extends ListenError {
	readonly port: number;

	constructor(port: number, options?: { cause?: unknown }) {
		super(
			`Night Shift cannot listen on port ${port}: another program uses it. Stop that program or start Night Shift with another port.`,
			options,
		);
		this.name = "PortTakenError";
		this.port = port;
	}
}

class AddressUnavailableError extends ListenError {
	constructor(hostname: string, options?: { cause?: unknown }) {
		super(
			`Night Shift cannot listen on ${hostname}: this computer has no such address. Use an address of this computer, for example 127.0.0.1.`,
			options,
		);
		this.name = "AddressUnavailableError";
	}
}

function listenErrorOf(hostname: string, port: number, error: unknown): Error {
	try {
		Bun.serve({ hostname, port: 0, fetch: () => new Response() }).stop(true);
	} catch {
		return new AddressUnavailableError(hostname, { cause: error });
	}
	if ((error as { code?: unknown }).code === "EADDRINUSE") {
		return new PortTakenError(port, { cause: error });
	}
	return error as Error;
}

export function serveDaemon(
	daemon: DaemonServe,
	options: {
		port: number;
		tlsPort?: number;
		oneListener?: boolean;
		fetch?: DaemonServe["fetch"];
	},
): Bun.Server<SocketData>[] {
	const fetch = options.fetch ?? daemon.fetch;
	const servers: Bun.Server<SocketData>[] = [];
	for (const listener of listeners({
		hostname: daemon.hostname,
		tls: Boolean(daemon.tls),
		port: options.port,
		tlsPort: options.tlsPort,
		oneListener: options.oneListener,
	})) {
		try {
			servers.push(
				Bun.serve<SocketData>({
					id: `nightshift:${listener.port}`,
					hostname: listener.hostname,
					port: listener.port,
					...(listener.tls && daemon.tls ? { tls: daemon.tls } : {}),
					fetch(request, server) {
						server.timeout(request, REQUEST_TIMEOUT_S);
						return fetch(request, server);
					},
					websocket: daemon.websocket,
				}),
			);
		} catch (error) {
			for (const server of servers) server.stop(true);
			throw listenErrorOf(listener.hostname, listener.port, error);
		}
	}
	return servers;
}

export function answersAt(server: Bun.Server<SocketData>): string {
	try {
		return server.url.href;
	} catch {
		const host = (server.hostname ?? "").replace(/^\[|\]$/g, "");
		return `${server.protocol}://[${host}]:${server.port}/`;
	}
}

export function portOf(value: string | undefined): number | undefined {
	const port = Number(value);
	return value && Number.isInteger(port) && port > 0 && port <= 65_535
		? port
		: undefined;
}
