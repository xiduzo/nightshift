import type {
	Context as ApiContext,
	Services as ApiServices,
} from "@nightshift/api/context";
import {
	type Auth,
	type HostPolicy,
	type LocalSession,
	wireAccess,
	wireLogin,
} from "@nightshift/auth";
import { askedHostOf, deviceVersionOf } from "@nightshift/devices";
import type { Context as HonoContext } from "hono";

import { fromThisComputer } from "./this-computer";

export type HttpServices = ApiServices & {
	auth: Auth;
	localSession: LocalSession;
	hostPolicy: HostPolicy;
	trustedOrigins: ReadonlySet<string>;
	deviceKeyOf: (headers: Headers) => Promise<ApiContext["deviceKey"]>;
	answerMcp: (request: Request, context: ApiContext) => Promise<Response>;
};

export type RequestContexts = {
	access(
		context: HonoContext,
	): ReturnType<ReturnType<typeof wireAccess>["openRequest"]>;
	authAccess(
		context: HonoContext,
	): ReturnType<ReturnType<typeof wireAccess>["openAuthEndpoint"]>;
	createContext(
		context: HonoContext,
		options?: { signedOut?: boolean },
	): Promise<ApiContext>;
	mcp(request: Request): Promise<Response>;
};

export function requestContexts(services: HttpServices): RequestContexts {
	const {
		auth,
		localSession,
		hostPolicy,
		trustedOrigins,
		deviceKeyOf,
		answerMcp,
		...apiServices
	} = services;
	const { db } = apiServices;
	const accessWire = wireAccess({ auth, db });
	const login = wireLogin({ auth, db });

	const isLocal = (context: HonoContext): boolean =>
		!context.req.raw.headers.has("authorization") &&
		fromThisComputer(context, trustedOrigins);

	const access = (context: HonoContext) =>
		accessWire.openRequest({
			headers: context.req.raw.headers,
			local: isLocal(context) ? localSession : null,
			policy: hostPolicy,
		});

	const mcp = accessWire.mcpDoor(
		{ policy: hostPolicy, people: localSession },
		(request, opened) =>
			answerMcp(request, {
				...apiServices,
				access: opened,
				deviceKey: null,
				deviceVersion: deviceVersionOf(request.headers),
				askedHost: askedHostOf(request.headers),
				fromThisComputer: false,
				requireTwoFactor: hostPolicy.requireTwoFactor,
				setLogin: (personId, input) => login.setLogin({ personId, input }),
				hasLogin: (personId) => login.hasLogin({ personId }),
			}),
	);

	return {
		access,
		mcp,
		authAccess: (context) =>
			accessWire.openAuthEndpoint({
				headers: context.req.raw.headers,
				local: isLocal(context) ? localSession : null,
				policy: hostPolicy,
			}),
		async createContext(context, options = {}) {
			const deviceKey = options.signedOut
				? null
				: await deviceKeyOf(context.req.raw.headers);
			const signedOut = deviceKey !== null || options.signedOut === true;
			return {
				...apiServices,
				access: signedOut
					? await accessWire.openRequest({
							headers: new Headers(),
							local: null,
							policy: hostPolicy,
						})
					: await access(context),
				deviceKey,
				deviceVersion: deviceVersionOf(context.req.raw.headers),
				askedHost: askedHostOf(context.req.raw.headers),
				fromThisComputer: !signedOut && isLocal(context),
				requireTwoFactor: hostPolicy.requireTwoFactor,
				setLogin: (personId, input) => login.setLogin({ personId, input }),
				hasLogin: (personId) => login.hasLogin({ personId }),
			};
		},
	};
}
