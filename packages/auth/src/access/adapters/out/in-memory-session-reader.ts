import type { SessionReader } from "../../application/ports";

export type TestSession = {
	user: { id: string; twoFactorEnabled?: boolean | null };
	session: { id: string; userId: string; activeOrganizationId?: string | null };
};

export function cookieOf(token: string): Headers {
	return new Headers({ cookie: `session=${token}` });
}

export function tokenOf(headers: Headers): string | null {
	const found = /(?:^|;\s*)session=([^;]+)/.exec(headers.get("cookie") ?? "");
	return found?.[1] ?? null;
}

export function inMemorySessionReader() {
	const sessions = new Map<string, TestSession>();
	const twin = {
		sessions,
		reads: 0,
		signIn(
			personId: string,
			options: { activeSpaceId?: string; twoFactorEnabled?: boolean } = {},
		): Headers {
			const token = `token-${sessions.size + 1}`;
			sessions.set(token, {
				user: {
					id: personId,
					twoFactorEnabled: options.twoFactorEnabled ?? false,
				},
				session: {
					id: `session-${token}`,
					userId: personId,
					activeOrganizationId: options.activeSpaceId ?? null,
				},
			});
			return cookieOf(token);
		},
		async read(headers: Headers) {
			twin.reads += 1;
			const token = tokenOf(headers);
			return (token && sessions.get(token)) || null;
		},
	};
	return twin satisfies SessionReader<TestSession>;
}

export type InMemorySessionReader = ReturnType<typeof inMemorySessionReader>;
