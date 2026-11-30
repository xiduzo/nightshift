import { blob, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { createdAt, updatedAt } from "./columns";

export const ydoc = sqliteTable("ydoc", {
	name: text("name").primaryKey(),
	state: blob("state", { mode: "buffer" }).notNull(),
	updatedAt: updatedAt(),
});

export const setting = sqliteTable("setting", {
	key: text("key").primaryKey(),
	value: text("value").notNull(),
	updatedAt: updatedAt(),
});

export const connection = sqliteTable("connection", {
	name: text("name").primaryKey(),
	description: text("description"),
	server: text("server").notNull(),
	createdAt: createdAt(),
	updatedAt: updatedAt(),
});

export const cliTool = sqliteTable("cli_tool", {
	name: text("name").primaryKey(),
	description: text("description"),
	createdAt: createdAt(),
	updatedAt: updatedAt(),
});

export const agentProfile = sqliteTable("agent_profile", {
	name: text("name").primaryKey(),
	description: text("description"),
	settings: text("settings").notNull(),
	createdAt: createdAt(),
	updatedAt: updatedAt(),
});

export const secret = sqliteTable("secret", {
	name: text("name").primaryKey(),
	createdAt: createdAt(),
	updatedAt: updatedAt(),
});
