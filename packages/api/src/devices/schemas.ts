import {
	type DevicesOverview,
	type JoinProgress,
	type LeaveResult,
	type MergePending,
	type MergePreview,
	type MergeResult,
	type OfferView,
	type OtherDeviceView,
	offerCapsSchema,
	type PairingReviewView,
	type SpaceDeviceView,
} from "@nightshift/devices";

import { z } from "zod";
import { exact } from "../output";
import { runStatusSchema } from "../runs";
import { deviceProfileSchema } from "../settings";

const hostRoleSchema = z.enum(["home", "guest"]);

const linkedHostSchema = z.object({
	hostId: z.string(),
	name: z.string(),
	role: hostRoleSchema,
	homeHost: z.boolean(),
	addresses: z.array(z.string()),
	address: z.string().nullable(),
	status: z.enum(["connecting", "online", "offline", "outdated", "revoked"]),
	since: z.number(),
	fingerprint: z.string().nullable(),
	update: z.string().nullable(),
	spaces: z.array(
		z.object({ id: z.string(), name: z.string(), personal: z.boolean() }),
	),
});

const pairedDeviceSchema = z.object({
	id: z.string(),
	name: z.string(),
	dev: z.boolean().optional(),
	platform: z.string(),
	ownerId: z.string(),
	homeHost: z.string().nullable(),
	lastSeenAt: z.number().nullable(),
	online: z.boolean(),
	pairedAt: z.number(),
	revokedAt: z.number().nullable(),
	update: z.string().nullable(),
});

export const devicesOverviewSchema = exact<DevicesOverview>()(
	z.object({
		thisComputer: z
			.object({
				id: z.string(),
				name: z.string(),
				platform: z.string(),
				keyStore: z.enum(["keychain", "file"]),
				host: z.object({
					enabled: z.boolean(),
					addresses: z.array(z.string()),
					reachable: z.enum(["this-computer", "network"]),
					restartNeeded: z.boolean(),
					fingerprint: z.string().nullable(),
				}),
				hosts: z.array(linkedHostSchema),
			})
			.nullable(),
		devices: z.array(pairedDeviceSchema),
	}),
);

export const spaceDeviceViewSchema = exact<SpaceDeviceView>()(
	z.object({
		id: z.string(),
		name: z.string(),
		online: z.boolean().nullable(),
		thisDevice: z.boolean(),
		mine: z.boolean(),
		owner: z.string().nullable(),
		platform: z.string().nullable(),
		lastSeenAt: z.number().nullable(),
		clones: z.array(
			z.object({ projectId: z.string(), projectName: z.string() }),
		),
		offers: z.array(
			offerCapsSchema.extend({ profile: z.string(), profileName: z.string() }),
		),
	}),
);

export const otherDeviceViewSchema = exact<OtherDeviceView>()(
	z.object({
		id: z.string(),
		name: z.string(),
		online: z.boolean().nullable(),
		platform: z.string().nullable(),
		profiles: z.array(deviceProfileSchema),
		secrets: z.array(
			z.object({ name: z.string(), setAt: z.number().nullable() }),
		),
		checkedAt: z.number().nullable(),
	}),
);

export const pairingReviewViewSchema = exact<PairingReviewView>()(
	z.object({
		userCode: z.string(),
		hostAdmin: z.boolean(),
		home: z.boolean().nullable(),
		status: z.enum(["pending", "approved", "denied"]),
		device: z.object({
			id: z.string(),
			name: z.string().nullable(),
			platform: z.string().nullable(),
		}),
		fingerprint: z.string().nullable(),
	}),
);

export const mergePreviewSchema = exact<MergePreview>()(
	z.object({
		host: z.object({ id: z.string(), name: z.string() }),
		projects: z.array(
			z.object({
				id: z.string(),
				name: z.string(),
				remote: z.string().nullable(),
				removed: z.boolean(),
				runs: z.number(),
				into: z.enum(["new", "same-remote", "shared", "apart"]),
				sharedSpace: z.object({ id: z.string(), name: z.string() }).nullable(),
				renamedFlows: z.array(z.object({ from: z.string(), to: z.string() })),
				schedules: z.number(),
			}),
		),
		runs: z.number(),
	}),
);

const mergeStateSchema = z.enum(["planned", "mapped", "moved", "pushed"]);

export const mergePendingSchema = exact<MergePending>()(
	z.object({
		pending: z.boolean(),
		state: mergeStateSchema.nullable(),
		hostName: z.string().nullable(),
		blocked: z.string().nullable(),
	}),
);

export const mergeResultSchema = exact<MergeResult>()(
	z.object({
		state: mergeStateSchema,
		projects: z.number(),
		runs: z.number(),
		backup: z.string(),
	}),
);

export const leaveResultSchema = exact<LeaveResult>()(
	z.object({
		host: z.object({ id: z.string(), name: z.string() }),
		told: z.boolean(),
		split: z
			.object({
				state: z.enum(["planned", "moved", "done"]),
				spaceId: z.string(),
				projects: z.number(),
				runs: z.number(),
				unpinned: z.number(),
				backup: z.string(),
			})
			.nullable(),
		waiting: z.string().nullable(),
		keyKept: z.boolean(),
	}),
);

export const joinProgressSchema = exact<JoinProgress>()(
	z.discriminatedUnion("kind", [
		z.object({
			kind: z.literal("code"),
			userCode: z.string(),
			verificationUri: z.string().nullable(),
			verificationUriComplete: z.string().nullable(),
			fingerprint: z.string().nullable(),
			expiresAt: z.number(),
		}),
		z.object({
			kind: z.literal("joined"),
			hostId: z.string(),
			hostName: z.string(),
			role: hostRoleSchema,
			hostAdmin: z.boolean(),
			restart: z.boolean().optional(),
		}),
		z.object({ kind: z.literal("merge-preview"), preview: mergePreviewSchema }),
		z.object({ kind: z.literal("merged"), result: mergeResultSchema }),
		z.object({ kind: z.literal("merge-skipped"), reason: z.string() }),
	]),
);

const twoFactorSchema = z.object({
	enabled: z.boolean(),
	required: z.boolean(),
	setUpNeeded: z.boolean(),
	trustedBrowserDays: z.number().int().positive(),
});

export const accountStatusSchema = z.union([
	z.object({
		signedIn: z.boolean(),
		person: z.null(),
		version: z.null(),
		thisComputer: z.boolean(),
		hasPassword: z.boolean(),
		twoFactor: twoFactorSchema,
	}),
	z.object({
		signedIn: z.boolean(),
		person: z.object({ name: z.string(), email: z.string() }),
		version: z.number().nullable(),
		thisComputer: z.boolean(),
		hasPassword: z.boolean(),
		twoFactor: twoFactorSchema,
	}),
]);

const offerViewSchema = exact<OfferView>()(
	offerCapsSchema.extend({
		spaceId: z.string(),
		spaceName: z.string(),
		profile: z.string(),
		profileName: z.string(),
		offeredAt: z.number(),
		listed: z.boolean(),
		runs: z.array(
			z.object({
				id: z.string(),
				title: z.string(),
				status: runStatusSchema,
				startedBy: z.string().nullable(),
				createdAt: z.number(),
			}),
		),
	}),
);

export const offerListSchema = z.object({
	offers: z.array(offerViewSchema),
	spaces: z.array(
		z.object({ id: z.string(), name: z.string(), personal: z.boolean() }),
	),
});
