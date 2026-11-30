import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const daemonLease = sqliteTable("daemon_lease", {
	id: integer("id").primaryKey(),
	owner: text("owner"),
	host: text("host").notNull(),
	pid: integer("pid").notNull(),
	epoch: integer("epoch").notNull(),
	acquiredAt: integer("acquired_at", { mode: "timestamp_ms" }).notNull(),
	heartbeatAt: integer("heartbeat_at", { mode: "timestamp_ms" }).notNull(),
});
