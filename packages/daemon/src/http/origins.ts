export const desktopOrigins = ["views://mainview"];

export const phoneOrigins = ["nightshift://"];

export function localOrigins(port: number): string[] {
	return [`http://localhost:${port}`, `http://127.0.0.1:${port}`];
}

export function authOriginsOf(port: number): string[] {
	return [...desktopOrigins, ...localOrigins(port)];
}

export function hostAuthOrigins(settings: {
	host: boolean;
	hostAddresses: readonly string[];
}): string[] {
	const addresses = settings.hostAddresses.flatMap((address) => {
		try {
			return [new URL(address).origin];
		} catch {
			return [];
		}
	});
	return settings.host ? [...addresses, ...phoneOrigins] : addresses;
}

export function trustedOriginsOf(
	env: { CORS_ORIGIN: string; BETTER_AUTH_URL: string },
	port: number,
): ReadonlySet<string> {
	return new Set([
		new URL(env.CORS_ORIGIN).origin,
		new URL(env.BETTER_AUTH_URL).origin,
		...desktopOrigins,
		...localOrigins(port),
	]);
}
