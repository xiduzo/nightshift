import { parseInstant } from "@nightshift/client";

export type SignedInPerson = { id: string; name: string; email: string };

export type KeptSession = { user: SignedInPerson };

function textOf(value: unknown): string | null {
	return typeof value === "string" && value.length > 0 ? value : null;
}

function parsed(raw: string): unknown {
	try {
		return JSON.parse(raw);
	} catch {
		return null;
	}
}

export function keptSessionFrom(
	raw: string | null,
	now: number,
): KeptSession | null {
	if (!raw) return null;
	const value = parsed(raw) as {
		user?: { id?: unknown; name?: unknown; email?: unknown };
		session?: { id?: unknown; expiresAt?: unknown };
	} | null;
	const id = textOf(value?.user?.id);
	const sessionId = textOf(value?.session?.id);
	const expiresAt = textOf(value?.session?.expiresAt);
	if (!id || !sessionId || !expiresAt) return null;
	if (!(parseInstant(expiresAt) > now)) return null;
	return {
		user: {
			id,
			name: typeof value?.user?.name === "string" ? value.user.name : "",
			email: typeof value?.user?.email === "string" ? value.user.email : "",
		},
	};
}
