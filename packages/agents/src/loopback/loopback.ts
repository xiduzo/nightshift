import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";

const WATCH_MS = 2_000;
const PROBE_TIMEOUT_MS = 2_000;
const HEALTH_PATH = "/health";

export type LoopbackState<R> = {
	server: ReturnType<typeof Bun.serve> | undefined;
	port: number | undefined;
	routes: Map<string, R & { token: string }>;
	watch: ReturnType<typeof setInterval> | undefined;
	healing: Promise<void> | undefined;
};

export function newLoopbackState<R>(): LoopbackState<R> {
	return {
		server: undefined,
		port: undefined,
		routes: new Map(),
		watch: undefined,
		healing: undefined,
	};
}

type LoopbackKind<R> = {
	name: string;
	prefix: string;
	state(): LoopbackState<R>;
	handle(route: R, request: Request, rest: string[]): Promise<Response>;
	refuse(why: "unknown" | "ended" | "unauthorized"): Response;
};

function bearerMatches(header: string | null, token: string): boolean {
	const a = Buffer.from(header ?? "");
	const b = Buffer.from(`Bearer ${token}`);
	return a.length === b.length && timingSafeEqual(a, b);
}

async function alive(port: number): Promise<boolean> {
	try {
		const response = await fetch(`http://127.0.0.1:${port}${HEALTH_PATH}`, {
			signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
		});
		return response.ok && (await response.text()) === "ok";
	} catch {
		return false;
	}
}

export function createLoopback<R extends object>(kind: LoopbackKind<R>) {
	const { name, prefix, state } = kind;

	async function answer(request: Request): Promise<Response> {
		const { pathname } = new URL(request.url);
		if (pathname === HEALTH_PATH) return new Response("ok");
		if (!pathname.startsWith(prefix)) return kind.refuse("unknown");
		const [id = "", ...rest] = pathname.slice(prefix.length).split("/");
		const route = state().routes.get(id);
		if (!route) return kind.refuse("ended");
		const header = request.headers.get("authorization");
		if (!bearerMatches(header, route.token)) return kind.refuse("unauthorized");
		return kind.handle(route, request, rest);
	}

	const listen = (port: number) => {
		const server = Bun.serve({
			hostname: "127.0.0.1",
			port,
			idleTimeout: 0,
			fetch: answer,
		});
		server.unref();
		return server;
	};

	async function heal(s: LoopbackState<R>): Promise<void> {
		const lost = s.port;
		if (s.server && lost !== undefined && (await alive(lost))) return;
		if (lost !== undefined) {
			console.error(
				`[${name}] Port ${lost} stopped answering with ${s.routes.size} open route(s). Opening it again.`,
			);
		}
		try {
			s.server = listen(lost ?? 0);
		} catch {
			s.server?.stop(true);
			try {
				s.server = listen(lost ?? 0);
			} catch (error) {
				console.error(
					`[${name}] Port ${lost} is taken. Open routes cannot be reached.`,
					error,
				);
				s.server = listen(0);
			}
		}
		s.port = s.server.port;
	}

	async function ensureListening(): Promise<number> {
		const s = state();
		s.healing ??= heal(s).finally(() => {
			s.healing = undefined;
		});
		await s.healing;
		return s.port as number;
	}

	function startWatch(): void {
		const s = state();
		if (s.watch) return;
		s.watch = setInterval(() => {
			if (s.routes.size === 0) {
				clearInterval(s.watch);
				s.watch = undefined;
				return;
			}
			ensureListening().catch((error) => {
				console.error(`[${name}] Could not check the listener.`, error);
			});
		}, WATCH_MS);
		s.watch.unref?.();
	}

	return async function open(route: R) {
		const port = await ensureListening();
		const id = randomUUID();
		const token = randomBytes(24).toString("hex");
		const { routes } = state();
		routes.set(id, { ...route, token });
		startWatch();
		return {
			url: `http://127.0.0.1:${port}${prefix}${id}`,
			token,
			close: () => {
				routes.delete(id);
			},
		};
	};
}
