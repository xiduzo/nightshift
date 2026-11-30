export const DEFAULT_PORT = 3000;

export const DESKTOP_PORT = 4300;

export function daemonPort(
	env: Record<string, string | undefined> = process.env,
): number {
	return Number(env.PORT || DEFAULT_PORT);
}
