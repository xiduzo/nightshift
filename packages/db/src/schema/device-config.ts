import { blob, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { updatedAt } from "./columns";

export const ydoc = sqliteTable("ydoc", {
	name: text("name").primaryKey(),
	state: blob("state", { mode: "buffer" }).notNull(),
	updatedAt: updatedAt(),
});
