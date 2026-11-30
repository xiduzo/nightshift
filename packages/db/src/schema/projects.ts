import {
	index,
	integer,
	sqliteTable,
	text,
	uniqueIndex,
} from "drizzle-orm/sqlite-core";

import { createdAt, spaceId } from "./columns";
import { device } from "./devices";

export const project = sqliteTable(
	"project",
	{
		id: text("id").primaryKey(),
		spaceId: spaceId(),
		name: text("name").notNull(),
		remote: text("remote"),
		folder: integer("folder", { mode: "boolean" }).notNull().default(true),
		createdAt: createdAt(),
		removedAt: integer("removed_at", { mode: "timestamp_ms" }),
	},
	(table) => [
		uniqueIndex("project_remote_idx").on(table.remote),
		index("project_spaceId_idx").on(table.spaceId),
	],
);

export const clone = sqliteTable(
	"clone",
	{
		id: text("id").primaryKey(),
		spaceId: spaceId(),
		projectId: text("project_id")
			.notNull()
			.references(() => project.id),
		deviceId: text("device_id")
			.notNull()
			.references(() => device.id),
		path: text("path").notNull(),
		createdAt: createdAt(),
	},
	(table) => [
		uniqueIndex("clone_deviceId_path_idx").on(table.deviceId, table.path),
		uniqueIndex("clone_projectId_deviceId_idx").on(
			table.projectId,
			table.deviceId,
		),
	],
);
