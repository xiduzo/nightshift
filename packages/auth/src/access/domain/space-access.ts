import { Refusal } from "@nightshift/refusal";

export type SessionOf = {
	user: { id: string; twoFactorEnabled?: boolean | null };
	session: { userId: string; activeOrganizationId?: string | null };
};

export type TwoFactorRequired = "TWO_FACTOR_REQUIRED";

export type HostDecision =
	| { allowed: true }
	| { allowed: false; code: TwoFactorRequired; message: string };

export type AccessRefusal = {
	allowed: false;
	code: "UNAUTHORIZED" | "FORBIDDEN" | "NOT_FOUND" | TwoFactorRequired;
	status: 401 | 403 | 404;
	message: string;
};

export type SpaceAccessOf<S> =
	| { allowed: true; session: S; spaceId: string }
	| AccessRefusal;

export const SIGNED_OUT: AccessRefusal = {
	allowed: false,
	code: "UNAUTHORIZED",
	status: 401,
	message: "Sign in to use Night Shift.",
};

export const ROLE_REFUSAL: AccessRefusal = {
	allowed: false,
	code: "FORBIDDEN",
	status: 403,
	message:
		"Your role in this Space does not allow this. Ask an owner or admin of the Space to change your role.",
};

export class RoleRefusal extends Refusal {
	constructor() {
		super("forbidden", ROLE_REFUSAL.message);
		this.name = "RoleRefusal";
	}
}

export function spaceAccess<S extends { user: unknown }>(access: {
	session: S | null;
	spaceId: string | null;
	hostAccess: HostDecision;
}): SpaceAccessOf<S> {
	const { session, spaceId, hostAccess } = access;
	if (!session?.user || !spaceId) return SIGNED_OUT;
	if (!hostAccess.allowed) return { ...hostAccess, status: 403 };
	return { allowed: true, session, spaceId };
}
