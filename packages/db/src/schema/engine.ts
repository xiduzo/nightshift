import {
	blob,
	integer,
	primaryKey,
	sqliteTable,
	text,
} from "drizzle-orm/sqlite-core";

export const lgCheckpoint = sqliteTable(
	"lg_checkpoint",
	{
		threadId: text("thread_id").notNull(),
		checkpointNs: text("checkpoint_ns").notNull().default(""),
		checkpointId: text("checkpoint_id").notNull(),
		parentCheckpointId: text("parent_checkpoint_id"),
		type: text("type"),
		checkpoint: blob("checkpoint", { mode: "buffer" }),
		metadata: blob("metadata", { mode: "buffer" }),
	},
	(table) => [
		primaryKey({
			columns: [table.threadId, table.checkpointNs, table.checkpointId],
		}),
	],
);

export const lgWrite = sqliteTable(
	"lg_write",
	{
		threadId: text("thread_id").notNull(),
		checkpointNs: text("checkpoint_ns").notNull().default(""),
		checkpointId: text("checkpoint_id").notNull(),
		taskId: text("task_id").notNull(),
		taskPath: text("task_path").notNull().default(""),
		idx: integer("idx").notNull(),
		channel: text("channel").notNull(),
		type: text("type"),
		value: blob("value", { mode: "buffer" }),
	},
	(table) => [
		primaryKey({
			columns: [
				table.threadId,
				table.checkpointNs,
				table.checkpointId,
				table.taskId,
				table.idx,
			],
		}),
	],
);
