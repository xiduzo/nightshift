import {
	blob,
	index,
	integer,
	sqliteTable,
	text,
} from "drizzle-orm/sqlite-core";

import { updatedAt } from "./columns";

export const ydoc = sqliteTable("ydoc", {
	name: text("name").primaryKey(),
	state: blob("state", { mode: "buffer" }).notNull(),
	updatedAt: updatedAt(),
});

export const ydocUpdate = sqliteTable(
	"ydoc_update",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		name: text("name")
			.notNull()
			.references(() => ydoc.name, { onDelete: "cascade" }),
		update: blob("update", { mode: "buffer" }).notNull(),
		folded: integer("folded", { mode: "boolean" }).notNull().default(false),
	},
	(table) => [index("ydoc_update_name_idx").on(table.name)],
);
