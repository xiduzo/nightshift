import type { Database } from "@nightshift/db";
import { now } from "@nightshift/time";
import type { Auth, Session } from "../../auth";
import { betterAuthSessions } from "./adapters/out/better-auth-sessions";
import { findToken } from "./application/find-token";
import { pickHeaders } from "./application/pick-headers";
import { resolveSession } from "./application/resolve-session";
import { createTokenCell } from "./domain/local-token";

export type LocalSessionDeps = {
	auth: Auth;
	db: Database;
	personId: string;
};

export type LocalSession = {
	resolve(
		headers: Headers,
	): Promise<{ session: Session | null; headers: Headers }>;
	headers(headers: Headers): Promise<Headers>;
};

export function wireLocalSession(deps: LocalSessionDeps): LocalSession {
	const ports = {
		sessions: betterAuthSessions(deps.auth, deps.db),
		token: createTokenCell(),
		now,
	};
	const bound = { ...ports, findToken: findToken(ports) };
	const resolve = resolveSession(bound);
	const pick = pickHeaders(bound);
	const { personId } = deps;
	return {
		resolve: (headers) => resolve({ personId, headers }),
		headers: (headers) => pick({ personId, headers }),
	};
}
