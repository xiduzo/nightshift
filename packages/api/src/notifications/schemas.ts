import {
	type InAppItem,
	type NotificationSettings,
	notificationSettingsSchema,
	type PushTargetView,
	pushKindSchema,
} from "@nightshift/notifications";
import { z } from "zod";

import { exact } from "../output";

export const settingsSchema = exact<NotificationSettings>()(
	notificationSettingsSchema,
);

export const pushTargetSchema = exact<PushTargetView>()(
	z.object({
		id: z.string(),
		kind: pushKindSchema,
		name: z.string(),
		platform: z.string(),
		createdAt: z.number(),
		lastSeenAt: z.number().nullable(),
	}),
);

const noticeKindSchema = z.enum([
	"gate-opened",
	"run-finished",
	"run-failed",
	"device-wait",
]);

export const notificationItemSchema = exact<InAppItem>()(
	z.discriminatedUnion("kind", [
		z.object({
			kind: noticeKindSchema,
			key: z.string(),
			spaceId: z.string(),
			runId: z.string(),
			stepId: z.string().nullable(),
			title: z.string(),
			body: z.string().optional(),
			alert: z.boolean(),
			at: z.number(),
		}),
		z.object({
			kind: z.literal("gate-closed"),
			key: z.string(),
			runId: z.string(),
			stepId: z.string(),
			at: z.number(),
		}),
		z.object({
			kind: z.literal("wait-ended"),
			key: z.string(),
			runId: z.string(),
			stepId: z.string(),
			at: z.number(),
		}),
		z.object({
			kind: z.literal("run-changed"),
			spaceId: z.string(),
			runId: z.string(),
			progress: z.boolean(),
			at: z.number(),
		}),
		z.object({
			kind: z.literal("schedules-changed"),
			spaceId: z.string(),
			projectId: z.string(),
			at: z.number(),
		}),
		z.object({
			kind: z.literal("learnings-changed"),
			spaceId: z.string(),
			projectId: z.string(),
			at: z.number(),
		}),
		z.object({
			kind: z.literal("projects-changed"),
			spaceId: z.string(),
			at: z.number(),
		}),
		z.object({
			kind: z.literal("document-changed"),
			name: z.string(),
			spaceId: z.string().nullable(),
			at: z.number(),
		}),
	]),
);

export const watchInputSchema = z
	.object({
		phone: z.boolean().optional(),
	})
	.optional();

export const webPushKeySchema = z.object({
	publicKey: z.string().nullable(),
});
