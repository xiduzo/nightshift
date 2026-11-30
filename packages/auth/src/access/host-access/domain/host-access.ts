export type HostPolicy = {
	requireTwoFactor: boolean;
};

export const OPEN_HOST: HostPolicy = { requireTwoFactor: false };

export const TWO_FACTOR_REQUIRED = "TWO_FACTOR_REQUIRED";

export const TWO_FACTOR_REQUIRED_MESSAGE =
	"This Host asks for two-factor sign-in. Turn it on for your account to continue.";

export type HostAccess =
	| { allowed: true }
	| {
			allowed: false;
			code: typeof TWO_FACTOR_REQUIRED;
			message: string;
	  };

export type HostCaller = {
	session: { user: { twoFactorEnabled?: boolean | null } } | null;
	fromThisComputer: boolean;
	device?: boolean;
};

const ALLOWED: HostAccess = { allowed: true };

export function hostAccess(policy: HostPolicy, caller: HostCaller): HostAccess {
	if (!policy.requireTwoFactor) return ALLOWED;
	if (caller.device || caller.fromThisComputer) return ALLOWED;
	if (!caller.session) return ALLOWED;
	if (caller.session.user.twoFactorEnabled === true) return ALLOWED;
	return {
		allowed: false,
		code: TWO_FACTOR_REQUIRED,
		message: TWO_FACTOR_REQUIRED_MESSAGE,
	};
}

const WHILE_SETTING_UP = [
	/^\/get-session$/,
	/^\/list-accounts$/,
	/^\/sign-out$/,
	/^\/sign-in\//,
	/^\/sign-up\//,
	/^\/two-factor\//,
	/^\/ok$/,
	/^\/error$/,
];

export function authEndpointAllowed(access: HostAccess, path: string): boolean {
	if (access.allowed) return true;
	const clean = path.split("?")[0]?.replace(/\/+$/, "") ?? "";
	return WHILE_SETTING_UP.some((pattern) => pattern.test(clean));
}

export function hostPolicyFromEnv(env: {
	NIGHTSHIFT_REQUIRE_TWO_FACTOR?: string;
}): HostPolicy {
	const raw = env.NIGHTSHIFT_REQUIRE_TWO_FACTOR?.trim().toLowerCase() ?? "";
	if (["on", "true", "1", "yes"].includes(raw)) {
		return { requireTwoFactor: true };
	}
	if (["", "off", "false", "0", "no"].includes(raw)) return OPEN_HOST;
	throw new Error(
		`NIGHTSHIFT_REQUIRE_TWO_FACTOR is "${env.NIGHTSHIFT_REQUIRE_TWO_FACTOR}". Use on or off.`,
	);
}
