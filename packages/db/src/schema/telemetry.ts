import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { createdAt } from "./columns";

export const usageInstall = sqliteTable("usage_install", {
	id: integer("id").primaryKey(),
	installId: text("install_id").notNull(),
	hmacKey: text("hmac_key").notNull(),
	activeOn: text("active_on"),
	createdAt: createdAt(),
});

export const usageOutbox = sqliteTable("usage_outbox", {
	id: integer("id").primaryKey({ autoIncrement: true }),
	at: integer("at").notNull(),
	body: text("body").notNull(),
	createdAt: createdAt(),
});

export const usageSent = sqliteTable("usage_sent", {
	id: integer("id").primaryKey(),
	body: text("body").notNull(),
	sentAt: integer("sent_at").notNull(),
});
