import type { Database } from "@nightshift/db";
import type { Auth } from "../../auth";
import { betterAuthCredentials } from "./adapters/out/better-auth-credentials";
import { drizzleSessionStore } from "./adapters/out/drizzle-session-store";
import { listLiveSessions } from "./application/list-live-sessions";
import { setLogin } from "./application/set-login";

export type LoginDeps = {
	auth: Auth;
	db: Database;
};

export type Login = {
	hasLogin: (request: { personId: string }) => Promise<boolean>;
	setLogin: ReturnType<typeof setLogin>;
	endSession: (request: {
		personId: string;
		sessionId: string;
	}) => Promise<boolean>;
	listLiveSessions: ReturnType<typeof listLiveSessions>;
};

export function wireLogin(deps: LoginDeps): Login {
	const ports = {
		credentials: betterAuthCredentials(deps.auth, deps.db),
		sessionStore: drizzleSessionStore(deps.db),
	};
	return {
		hasLogin: ({ personId }) => ports.credentials.hasPassword(personId),
		setLogin: setLogin(ports),
		endSession: ({ personId, sessionId }) =>
			ports.sessionStore.end(personId, sessionId),
		listLiveSessions: listLiveSessions(ports),
	};
}
