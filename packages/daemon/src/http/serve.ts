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

const HELD_HOSTNAME = "127.0.0.1";

export type HeldListener = {
	port: number;
	serve(daemon: DaemonServe, fetch: DaemonServe["fetch"]): void;
	refuse(): void;
	keep(): Bun.Server<SocketData>;
	stop(): void;
};

export function holdRequests(port: number): HeldListener {
	const ready = Promise.withResolvers<{
		fetch: DaemonServe["fetch"];
	} | null>();
	let sockets: Bun.WebSocketHandler<SocketData> | null = null;
	let server: Bun.Server<SocketData>;
	try {
		server = Bun.serve<SocketData>({
			id: `nightshift:${port}`,
			hostname: HELD_HOSTNAME,
			port,
			async fetch(request, server) {
				server.timeout(request, REQUEST_TIMEOUT_S);
				const daemon = await ready.promise;
				if (!daemon) {
					return new Response("Night Shift could not start.", { status: 503 });
				}
				return daemon.fetch(request, server);
			},
			websocket: {
				open: (ws) => sockets?.open?.(ws),
				message: (ws, message) => sockets?.message?.(ws, message),
				close: (ws, code, reason) => sockets?.close?.(ws, code, reason),
				pong: (ws, data) => sockets?.pong?.(ws, data),
			},
		});
	} catch (error) {
		throw listenErrorOf(HELD_HOSTNAME, port, error);
	}
	return {
		port: server.port ?? port,
		serve(daemon, fetch) {
			sockets = daemon.websocket;
			ready.resolve({ fetch });
		},
		refuse() {
			ready.resolve(null);
		},
		keep: () => server,
		stop() {
			server.stop(false);
		},
	};
}

function heldFor(held: HeldListener, listener: Listener): boolean {
	return (
		!listener.tls &&
		listener.hostname === HELD_HOSTNAME &&
		listener.port === held.port
	);
}

export function serveDaemon(
	daemon: DaemonServe,
	options: {
		port: number;
		tlsPort?: number;
		oneListener?: boolean;
		fetch?: DaemonServe["fetch"];
		held?: HeldListener;
	},
): Bun.Server<SocketData>[] {
	const fetch = options.fetch ?? daemon.fetch;
	const servers: Bun.Server<SocketData>[] = [];
	const { held } = options;
	const wanted = listeners({
		hostname: daemon.hostname,
		tls: Boolean(daemon.tls),
		port: options.port,
		tlsPort: options.tlsPort,
		oneListener: options.oneListener,
	});
	held?.serve(daemon, fetch);
	const kept = held && wanted.some((listener) => heldFor(held, listener));
	if (held && !kept) held.stop();
	for (const listener of wanted) {
		if (held && kept && heldFor(held, listener)) {
			servers.push(held.keep());
			continue;
		}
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
