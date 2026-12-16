import { randomUUID } from "node:crypto";
import type { Database } from "@nightshift/db";
import type { Auth, Session } from "../auth";
import { wireSpaces } from "../spaces";
import { mcpBearer } from "./adapters/in/mcp-bearer";
import { betterAuthOrganizations } from "./adapters/out/better-auth-organizations";
import { betterAuthSessionReader } from "./adapters/out/better-auth-session-reader";
import { authorizeDocument } from "./application/authorize-document";
import { openAuthEndpoint } from "./application/open-auth-endpoint";
import { openMcpRequest } from "./application/open-mcp-request";
import {
	type OpenRequest,
	openRequest,
	type RequestAccessOf,
} from "./application/open-request";
import type { PersonSessions, SyncDocuments } from "./application/ports";
import { MCP_SCOPE, mcpResourceOf } from "./domain/mcp-resource";
import type { SpaceAccessOf, TwoFactorRequired } from "./domain/space-access";
import type { SyncAuthorize } from "./domain/sync-access";
import type {
	HostAccess,
	HostPolicy,
	TWO_FACTOR_REQUIRED,
} from "./host-access";

export type AccessDeps = {
	auth: Auth;
	db: Database;
};

export type RequestAccess = RequestAccessOf<Session>;

export type SpaceAccess = SpaceAccessOf<Session>;

export type SyncSetup = SyncDocuments<Session>;

type Is<A extends B, B> = A;

export type HostRefusalCode = Is<
	typeof TWO_FACTOR_REQUIRED,
	TwoFactorRequired
> &
	Is<TwoFactorRequired, typeof TWO_FACTOR_REQUIRED>;

export type Access = {
	openRequest(request: OpenRequest<Session>): Promise<RequestAccess>;
	openAuthEndpoint(
		request: OpenRequest<Session>,
	): Promise<{ headers: Headers; hostAccess: HostAccess }>;
	authorizeDocuments(setup: SyncSetup): SyncAuthorize;
	mcpDoor(
		door: { policy: HostPolicy; people: PersonSessions },
		answer: (request: Request, access: RequestAccess) => Promise<Response>,
	): (request: Request) => Promise<Response>;
};

export function wireAccess(deps: AccessDeps): Access {
	const spaces = wireSpaces({ db: deps.db });
	const ports = {
		sessionReader: betterAuthSessionReader(deps.auth),
		organizations: betterAuthOrganizations(deps.auth),
		members: {
			spacesOf: async (personId: string) => spaces.listSpaces({ personId }),
			ensurePersonalSpace: async (personId: string) =>
				spaces.personal.ensurePersonalSpace({ personId }),
			roleOf: async (personId: string, spaceId: string) =>
				spaces.findRole({ personId, spaceId }),
		},
		newId: () => randomUUID(),
	};
	const open = openRequest(ports);
	return {
		openRequest: open,
		openAuthEndpoint: openAuthEndpoint(ports),
		authorizeDocuments: (setup) =>
			authorizeDocument({ ...ports, documents: setup, openRequest: open }),
		mcpDoor: ({ policy, people }, answer) => {
			const openMcp = openMcpRequest({
				personSessions: people,
				openRequest: open,
			});
			const bearer = mcpBearer(deps.auth, {
				resource: mcpResourceOf(deps.auth.options.baseURL ?? ""),
				scope: MCP_SCOPE,
			});
			return bearer(async (request, personId) =>
				answer(request, await openMcp({ personId, policy })),
			);
		},
	};
}
