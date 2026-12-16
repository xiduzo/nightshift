import { apiKey } from "@better-auth/api-key";
import { tryGetCurrentAuthEndpointContext } from "@better-auth/core/context";
import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import { expo } from "@better-auth/expo";
import { mcp } from "@better-auth/mcp";
import type { Database } from "@nightshift/db";
import { authSchema as schema } from "@nightshift/db";
import { Refusal } from "@nightshift/refusal";
import { now } from "@nightshift/time";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { createAccessControl } from "better-auth/plugins/access";
import { admin } from "better-auth/plugins/admin";
import { deviceAuthorization } from "better-auth/plugins/device-authorization";
import { jwt } from "better-auth/plugins/jwt";
import { organization } from "better-auth/plugins/organization";
import { twoFactor } from "better-auth/plugins/two-factor";
import {
	MCP_CONSENT_PAGE,
	MCP_LOGIN_PAGE,
	MCP_SCOPES,
	mcpPageOf,
	mcpResourceOf,
	TRUSTED_BROWSER_DAYS,
} from "./access";
import {
	DEVICE_KEY_PREFIX,
	PAIRING_CODE_TTL,
	PAIRING_POLL_INTERVAL,
} from "./devices";
import {
	HOST_ADMIN,
	type MemberChange,
	ROLE_PERMISSIONS,
	statements,
	wireSpaces,
} from "./spaces";

export type AuthConfig = {
	BETTER_AUTH_URL: string;
	BETTER_AUTH_SECRET: string;
	CORS_ORIGIN: string;
};

export const ac = createAccessControl(statements);
export const roles = {
	owner: ac.newRole(ROLE_PERMISSIONS.owner),
	admin: ac.newRole(ROLE_PERMISSIONS.admin),
	member: ac.newRole(ROLE_PERMISSIONS.member),
	viewer: ac.newRole(ROLE_PERMISSIONS.viewer),
};

function twoFactorPlugin() {
	return twoFactor({
		issuer: "Night Shift",
		trustDeviceMaxAge: TRUSTED_BROWSER_DAYS * 24 * 3600,
	});
}

export interface PairingPlugin
	extends ReturnType<typeof deviceAuthorization<undefined>> {}

function pairingPlugin(): PairingPlugin {
	return deviceAuthorization({
		expiresIn: PAIRING_CODE_TTL,
		interval: PAIRING_POLL_INTERVAL,
		validateClient: (clientId) => /^[\w-]{1,64}$/.test(clientId),
	});
}

function deviceKeyPlugin() {
	return apiKey({
		defaultPrefix: DEVICE_KEY_PREFIX,
		enableMetadata: true,
		rateLimit: { enabled: false },
		keyExpiration: { minExpiresIn: 1, maxExpiresIn: 365 },
	});
}

function mcpPlugin(env: AuthConfig) {
	const scopes = [...MCP_SCOPES];
	return mcp({
		resource: mcpResourceOf(env.BETTER_AUTH_URL),
		loginPage: mcpPageOf(MCP_LOGIN_PAGE, env.CORS_ORIGIN),
		consentPage: mcpPageOf(MCP_CONSENT_PAGE, env.CORS_ORIGIN),
		scopes,
		allowDynamicClientRegistration: true,
		allowUnauthenticatedClientRegistration: true,
		clientRegistrationDefaultApplicationType: "infer",
		clientRegistrationDefaultScopes: scopes,
		clientRegistrationAllowedScopes: scopes,
	});
}

const PERSONAL = "Nobody can join a personal Space. Create a Space to share.";

export const INVITATION_DAYS = 7;

export const PEER_ADDRESS_HEADER = "x-nightshift-peer";

export const CLIENT_IP_HEADERS = [
	"cf-connecting-ip",
	"x-forwarded-for",
	PEER_ADDRESS_HEADER,
];

export type AuthOptions = {
	onMembersChanged?: (spaceId: string) => Promise<void>;
	onMemberChange?: (change: MemberChange) => Promise<void>;
	trustedOrigins?: () => readonly string[];
};

export function createAuth(
	env: AuthConfig,
	database: Database,
	desktopOrigins: readonly string[] = [],
	options: AuthOptions = {},
) {
	const changed = async (change: MemberChange) => {
		await options.onMembersChanged?.(change.spaceId);
		await options.onMemberChange?.(change);
	};
	const spaces = wireSpaces({ db: database });
	return betterAuth({
		database: drizzleAdapter(database, {
			provider: "sqlite",
			schema,
		}),
		trustedOrigins: () => [
			env.CORS_ORIGIN,
			...desktopOrigins,
			...(options.trustedOrigins?.() ?? []),
		],
		appName: "Night Shift",
		emailAndPassword: { enabled: true },
		disabledPaths: ["/expo-authorization-proxy", "/token"],
		secret: env.BETTER_AUTH_SECRET,
		baseURL: env.BETTER_AUTH_URL,
		rateLimit: {
			enabled: true,
			storage: "memory",
			customRules: {
				"/sign-in/*": { window: 60, max: 5 },
				"/two-factor/verify-*": { window: 60, max: 5 },
			},
		},
		advanced: {
			defaultCookieAttributes: {
				sameSite: "none",
				secure: true,
				httpOnly: true,
			},
			ipAddress: { ipAddressHeaders: CLIENT_IP_HEADERS },
		},
		hooks: {
			before: createAuthMiddleware(async (ctx) => {
				if (ctx.path !== "/sign-up/email") return;
				const refusal = await spaces.members.checkSignUp({
					body: ctx.body ?? {},
					now: now(),
				});
				if (refusal) refuse(refusal);
			}),
		},
		databaseHooks: {
			user: {
				create: {
					before: async (data) => ({
						data: {
							...data,
							role: (await spaces.members.hasHostAdmin()) ? "user" : HOST_ADMIN,
						},
					}),
					after: async (created) => {
						await spaces.personal.ensurePersonalSpace({
							personId: created.id,
						});
					},
				},
			},
			session: {
				create: {
					before: async (session) => ({
						data: {
							...session,
							activeOrganizationId: await spaces.findActiveSpace({
								personId: session.userId,
								activeSpaceId:
									typeof session.activeOrganizationId === "string"
										? session.activeOrganizationId
										: null,
							}),
						},
					}),
				},
			},
		},
		plugins: [
			expo(),
			admin({ defaultRole: "user", adminRoles: [HOST_ADMIN] }),
			twoFactorPlugin(),
			pairingPlugin(),
			deviceKeyPlugin(),
			jwt({ disableSettingJwtHeader: true }),
			mcpPlugin(env),
			organization({
				ac,
				roles,
				invitationExpiresIn: INVITATION_DAYS * 24 * 3600,
				schema: {
					organization: {
						additionalFields: {
							personal: {
								type: "boolean",
								required: false,
								defaultValue: false,
								input: false,
							},
						},
					},
				},
				organizationHooks: {
					beforeCreateInvitation: async ({ organization }) => {
						if (organization.personal) refuse(PERSONAL);
					},
					beforeAddMember: async ({ organization }) => {
						if (organization.personal) refuse(PERSONAL);
					},
					beforeDeleteOrganization: async ({ organization }) => {
						if (organization.personal) {
							refuse("A personal Space stays as long as its Person.");
						}
					},
					afterCreateOrganization: ({ organization, member, user }) =>
						changed({
							kind: "joined",
							spaceId: organization.id,
							personId: user.id,
							role: member.role,
							by: user.id,
						}),
					afterAddMember: ({ organization, member, user }) =>
						changed({
							kind: "joined",
							spaceId: organization.id,
							personId: user.id,
							role: member.role,
							by: actor(),
						}),
					afterRemoveMember: ({ organization, user }) =>
						changed({
							kind: "removed",
							spaceId: organization.id,
							personId: user.id,
							by: actor(),
						}),
					afterUpdateMemberRole: ({
						organization,
						member,
						user,
						previousRole,
					}) =>
						changed({
							kind: "role",
							spaceId: organization.id,
							personId: user.id,
							role: member.role,
							previousRole,
							by: actor(),
						}),
					afterAcceptInvitation: ({ organization, member, user, invitation }) =>
						changed({
							kind: "joined",
							spaceId: organization.id,
							personId: user.id,
							role: member.role,
							by: user.id,
							invitedBy: invitation.inviterId,
						}),
				},
			}),
		],
	});
}

function actor(): string | null {
	const context = tryGetCurrentAuthEndpointContext()?.context as
		| { session?: { user?: { id?: string } } | null }
		| undefined;
	return context?.session?.user?.id ?? null;
}

function refuse(message: string): never {
	throw new APIError("FORBIDDEN", {
		message,
		cause: new Refusal("forbidden", message),
	});
}

export type Auth = ReturnType<typeof createAuth>;
export interface Session extends InferredSession {}
type InferredSession = Auth["$Infer"]["Session"];
