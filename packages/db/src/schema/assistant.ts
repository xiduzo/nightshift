import {
	index,
	integer,
	real,
	sqliteTable,
	text,
	uniqueIndex,
} from "drizzle-orm/sqlite-core";

import { spaceId } from "./columns";

export const answerCost = sqliteTable(
	"answer_cost",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		key: text("key").notNull(),
		spaceId: spaceId(),
		projectId: text("project_id"),
		personId: text("person_id").notNull(),
		agent: text("agent").notNull(),
		entry: text("entry"),
		inputTokens: integer("input_tokens").notNull(),
		outputTokens: integer("output_tokens").notNull(),
		costUsd: real("cost_usd"),
		at: integer("at", { mode: "timestamp_ms" }).notNull(),
		deviceId: text("device_id"),
		hostSeq: integer("host_seq"),
		sentAt: integer("sent_at", { mode: "timestamp_ms" }),
	},
	(table) => [
		index("answer_cost_space_at_idx").on(table.spaceId, table.at),
		uniqueIndex("answer_cost_key_idx").on(table.key),
	],
);
