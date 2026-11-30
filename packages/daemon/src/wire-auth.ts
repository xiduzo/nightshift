import {
	type AuthOptions,
	createAuth,
	hostPolicyFromEnv,
	type OwnedDevice,
	wireLocalSession,
	wireLogin,
	wireSpaces,
} from "@nightshift/auth";
import type { Database } from "@nightshift/db";
import { authOriginsOf, hostAuthOrigins } from "./http";
import type { DaemonEnv } from "./runtime";

type Auth = ReturnType<typeof createAuth>;

export function wireDaemonAuth(deps: {
	env: DaemonEnv;
	db: Database;
	port: number;
	authSecret: string;
	onMembersChanged: NonNullable<AuthOptions["onMembersChanged"]>;
	onMemberChange: NonNullable<AuthOptions["onMemberChange"]>;
	hostSettings: () => { host: boolean; hostAddresses: readonly string[] };
}) {
	const { env, db } = deps;
	const auth = createAuth(
		{
			BETTER_AUTH_URL: env.BETTER_AUTH_URL,
			BETTER_AUTH_SECRET: deps.authSecret,
			CORS_ORIGIN: env.CORS_ORIGIN,
		},
		db,
		authOriginsOf(deps.port),
		{
			onMembersChanged: (spaceId) => deps.onMembersChanged(spaceId),
			onMemberChange: (change) => deps.onMemberChange(change),
			trustedOrigins: () => hostAuthOrigins(deps.hostSettings()),
		},
	);
	const spaces = wireSpaces({ db });

	return {
		auth,
		hostPolicy: hostPolicyFromEnv(env),
		spaceIds: () => spaces.listSpaceIds(),
	};
}

export async function openOwner(deps: {
	db: Database;
	auth: Auth;
	self: {
		ownerId: () => Promise<OwnedDevice["ownerId"]>;
		setOwner: OwnedDevice["setOwner"];
	};
}) {
	const { db, auth } = deps;
	const spaces = wireSpaces({ db });
	const login = wireLogin({ auth, db });
	const person = await spaces.personal.findLocalPerson({
		self: {
			ownerId: await deps.self.ownerId(),
			setOwner: (personId) => deps.self.setOwner(personId),
		},
	});
	return {
		person,
		localSession: wireLocalSession({
			auth,
			db,
			personId: person.userId,
		}),
		ownerHasLogin: () => login.hasLogin({ personId: person.userId }),
	};
}
