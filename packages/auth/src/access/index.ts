export {
	MCP_CONSENT_PAGE,
	MCP_LOGIN_PAGE,
	MCP_PATH,
	MCP_SCOPES,
	mcpPageOf,
	mcpResourceOf,
} from "./domain/mcp-resource";
export {
	type AccessRefusal,
	ROLE_REFUSAL,
	RoleRefusal,
	spaceAccess,
} from "./domain/space-access";
export type {
	DocumentOf,
	SyncAccess,
	SyncAuthorize,
	SyncDeviceKey,
	SyncGrant,
} from "./domain/sync-access";
export {
	authEndpointAllowed,
	type HostAccess,
	type HostPolicy,
	hostPolicyFromEnv,
} from "./host-access";
export { type LocalSession, wireLocalSession } from "./local-session";
export { type Login, type LoginInput, wireLogin } from "./login";
export { TRUSTED_BROWSER_DAYS } from "./two-factor";
export {
	type Access,
	type RequestAccess,
	type SpaceAccess,
	type SyncSetup,
	wireAccess,
} from "./wire";
