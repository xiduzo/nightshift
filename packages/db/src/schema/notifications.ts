import {
	index,
	integer,
	primaryKey,
	sqliteTable,
	text,
	uniqueIndex,
} from "drizzle-orm/sqlite-core";

import { createdAt, updatedAt } from "./columns";

export const notificationSettings = sqliteTable("notification_settings", {
	personId: text("person_id").primaryKey(),
	gateOpened: integer("gate_opened", { mode: "boolean" })
		.notNull()
		.default(true),
	runFinished: integer("run_finished", { mode: "boolean" })
		.notNull()
		.default(true),
	runFailed: integer("run_failed", { mode: "boolean" }).notNull().default(true),
	deviceWait: integer("device_wait", { mode: "boolean" })
		.notNull()
		.default(true),
	quietStart: text("quiet_start"),
	quietEnd: text("quiet_end"),
	timeZone: text("time_zone").notNull().default("UTC"),
	screens: text("screens").notNull(),
	holdMinutes: integer("hold_minutes").notNull().default(3),
	pushUrgencies: text("push_urgencies").notNull(),
	updatedAt: updatedAt(),
});

export const pushTarget = sqliteTable(
	"push_target",
	{
		id: text("id").primaryKey(),
		personId: text("person_id").notNull(),
		kind: text("kind").notNull(),
		name: text("name").notNull(),
		platform: text("platform").notNull().default(""),
		endpoint: text("endpoint").notNull(),
		keys: text("keys"),
		sessionId: text("session_id"),
		createdAt: createdAt(),
		lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" }),
	},
	(table) => [
		index("push_target_personId_idx").on(table.personId),
		uniqueIndex("push_target_personId_endpoint_idx").on(
			table.personId,
			table.endpoint,
		),
	],
);

export const notificationDelivery = sqliteTable(
	"notification_delivery",
	{
		personId: text("person_id").notNull(),
		key: text("key").notNull(),
		kind: text("kind").notNull(),
		spaceId: text("space_id").notNull(),
		runId: text("run_id").notNull(),
		stepId: text("step_id"),
		title: text("title"),
		body: text("body"),
		status: text("status").notNull(),
		dueAt: integer("due_at", { mode: "timestamp_ms" }),
		sentTo: text("sent_to").notNull().default("[]"),
		heldFor: text("held_for").notNull().default("[]"),
		createdAt: createdAt(),
		sentAt: integer("sent_at", { mode: "timestamp_ms" }),
		withdrawnAt: integer("withdrawn_at", { mode: "timestamp_ms" }),
	},
	(table) => [
		primaryKey({ columns: [table.personId, table.key] }),
		index("notification_delivery_key_idx").on(table.key),
		index("notification_delivery_status_idx").on(table.status),
		index("notification_delivery_createdAt_idx").on(table.createdAt),
		index("notification_delivery_runId_idx").on(table.runId),
	],
);

export const webPushKey = sqliteTable("web_push_key", {
	id: text("id").primaryKey(),
	publicKey: text("public_key").notNull(),
	privateKey: text("private_key").notNull(),
	createdAt: createdAt(),
});
