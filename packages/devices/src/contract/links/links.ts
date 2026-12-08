import { z } from "zod";
import { deviceId } from "../procedure";

const listedSpaceSchema = z.object({
	id: z.string(),
	name: z.string(),
	personal: z.boolean(),
	role: z.string(),
});
export type ListedSpace = z.infer<typeof listedSpaceSchema>;

const hostSchema = z.object({
	id: deviceId,
	name: z.string(),
	addresses: z.array(z.string()),
});

export const hostHelloSchema = z.object({
	host: hostSchema,
	version: z.number(),
	epoch: z.string().min(1),
	deviceId: z.string(),
	personId: z.string(),
	spaces: z.array(listedSpaceSchema),
	hostAdmin: z.boolean(),
	devices: z.array(z.object({ id: z.string(), name: z.string() })).optional(),
});
export type HostHello = z.infer<typeof hostHelloSchema>;

export const phoneSchema = z.object({
	id: z.string(),
	name: z.string(),
	platform: z.string(),
	createdAt: z.number(),
	lastSeenAt: z.number().nullable(),
});
export type PhoneView = z.infer<typeof phoneSchema>;

export const pairingRedeemedSchema = z.union([
	z.object({ status: z.enum(["pending", "slow-down", "denied", "expired"]) }),
	z.object({
		status: z.literal("joined"),
		key: z.string().min(1),
		personId: z.string().min(1),
		host: hostSchema,
		deviceId,
		walkerSeq: z.number().int().nonnegative(),
		hostAdmin: z.boolean(),
	}),
]);
export type PairingRedeemed = z.infer<typeof pairingRedeemedSchema>;

export const pairingStartSchema = z.object({
	deviceCode: z.string(),
	userCode: z.string(),
	verificationUri: z.string(),
	verificationUriComplete: z.string(),
	expiresIn: z.number(),
	interval: z.number(),
	fingerprint: z.string().nullable(),
});
export type PairingStart = z.infer<typeof pairingStartSchema>;
