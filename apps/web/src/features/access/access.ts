export type AccessStatus = {
	signedIn: boolean;
	thisComputer: boolean;
	twoFactor: { setUpNeeded: boolean };
};

export const OUTSIDE_APP = ["/login", "/invite/", "/two-factor", "/connect"];

const BEFORE_TWO_FACTOR = ["/login", "/two-factor"];

const NOT_A_RETURN = ["/login", "/two-factor"];

const startsWithAny = (path: string, prefixes: readonly string[]) =>
	prefixes.some((prefix) => path.startsWith(prefix));

export function isOutsideApp(pathname: string): boolean {
	return startsWithAny(pathname, OUTSIDE_APP);
}

export function safeRedirect(value: unknown): string | undefined {
	if (typeof value !== "string" || !value.startsWith("/")) return undefined;
	if (value.startsWith("//") || value.startsWith("/\\")) return undefined;
	if (startsWithAny(value, NOT_A_RETURN)) return undefined;
	return value;
}

export function isConnectRequest(search: string): boolean {
	const params = new URLSearchParams(search);
	return params.has("sig") && params.has("client_id");
}

export type AccessRedirect = {
	to: "/login" | "/two-factor";
	redirect: string | undefined;
};

export function accessRedirect(
	status: AccessStatus,
	{ pathname, href }: { pathname: string; href: string },
): AccessRedirect | null {
	const back = href === "/" ? undefined : safeRedirect(href);
	if (
		status.twoFactor.setUpNeeded &&
		!startsWithAny(pathname, BEFORE_TWO_FACTOR)
	) {
		return { to: "/two-factor", redirect: back };
	}
	if (!status.signedIn && !status.thisComputer && !isOutsideApp(pathname)) {
		return { to: "/login", redirect: back };
	}
	return null;
}
