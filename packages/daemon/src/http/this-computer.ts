import type { Context } from "hono";

type BunServer = {
	requestIP?(request: Request): { address: string } | null;
};

const FORWARDED = [
	"forwarded",
	"x-forwarded-for",
	"x-forwarded-host",
	"x-real-ip",
	"cf-connecting-ip",
	"tailscale-user-login",
];

export function isThisComputer(
	address: string | null | undefined,
	request: { url: string; headers: Headers },
	trustedOrigins: ReadonlySet<string>,
): boolean {
	const loopback =
		address === "::1" ||
		address?.startsWith("127.") === true ||
		address?.startsWith("::ffff:127.") === true;
	if (!loopback) return false;
	if (FORWARDED.some((name) => request.headers.has(name))) return false;
	if (!isLoopbackName(request.url)) return false;
	const origin = request.headers.get("origin");
	return origin == null || trustedOrigins.has(origin);
}

function isLoopbackName(url: string): boolean {
	try {
		const { hostname } = new URL(url);
		return (
			hostname === "localhost" ||
			hostname === "[::1]" ||
			/^127\.\d+\.\d+\.\d+$/.test(hostname)
		);
	} catch {
		return false;
	}
}

export function fromThisComputer(
	context: Context,
	trustedOrigins: ReadonlySet<string>,
): boolean {
	return isThisComputer(peerAddress(context), context.req.raw, trustedOrigins);
}

export function peerAddress(context: Context): string | null {
	const server = context.env as BunServer | undefined;
	return server?.requestIP?.(context.req.raw)?.address ?? null;
}
