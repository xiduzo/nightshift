import type {
	InvitationView,
	PendingInvitation,
	Space,
	SpaceMember,
} from "@nightshift/auth";
import { z } from "zod";

import { exact } from "../output";

export const roleSchema = z.enum(["owner", "admin", "member", "viewer"]);

const spaceSchema = exact<Space>()(
	z.object({
		id: z.string(),
		name: z.string(),
		personal: z.boolean(),
		role: roleSchema,
	}),
);

export const spaceListSchema = z.object({
	active: z.string(),
	spaces: z.array(spaceSchema),
});

const spaceMemberSchema = exact<SpaceMember>()(
	z.object({
		id: z.string(),
		personId: z.string(),
		name: z.string(),
		email: z.string(),
		role: roleSchema,
		joinedAt: z.number(),
	}),
);

const pendingInvitationSchema = exact<PendingInvitation>()(
	z.object({
		id: z.string(),
		email: z.string(),
		role: roleSchema,
		inviterName: z.string(),
		expiresAt: z.number(),
	}),
);

export const memberListSchema = z.object({
	space: z.object({
		id: z.string(),
		name: z.string(),
		personal: z.boolean(),
		role: roleSchema.nullable(),
	}),
	you: z.string(),
	members: z.array(spaceMemberSchema),
	invitations: z.array(pendingInvitationSchema),
	can: z.object({
		invite: z.boolean(),
		remove: z.boolean(),
		changeRole: z.boolean(),
	}),
});

export const invitationViewSchema = exact<InvitationView>()(
	z.object({
		id: z.string(),
		spaceName: z.string(),
		email: z.string(),
		role: roleSchema,
		inviterName: z.string(),
		status: z.enum(["pending", "accepted", "canceled", "rejected", "expired"]),
		hasAccount: z.boolean(),
	}),
);
