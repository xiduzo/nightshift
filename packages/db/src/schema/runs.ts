import { sql } from "drizzle-orm";
import {
	index,
	integer,
	primaryKey,
	sqliteTable,
	text,
	uniqueIndex,
} from "drizzle-orm/sqlite-core";

import { createdAt, spaceId, updatedAt } from "./columns";
import { project } from "./projects";

export const flowCopy = sqliteTable("flow_copy", {
	hash: text("hash").primaryKey(),
	json: text("json").notNull(),
});

export const run = sqliteTable(
	"run",
	{
		id: text("id").primaryKey(),
		spaceId: spaceId(),
		projectId: text("project_id")
			.notNull()
			.references(() => project.id),
		flowName: text("flow_name"),
		flowHash: text("flow_hash")
			.notNull()
			.references(() => flowCopy.hash),
		bodyFlowsHash: text("body_flows_hash")
			.notNull()
			.references(() => flowCopy.hash),
		flowRevision: text("flow_revision"),
		bodyFlowRevisions: text("body_flow_revisions").notNull().default("{}"),
		title: text("title").notNull(),
		worktreePath: text("worktree_path").notNull(),
		branch: text("branch").notNull(),
		baseRef: text("base_ref").notNull(),
		walkerId: text("walker_id").notNull(),
		deviceId: text("device_id").notNull(),
		deviceNames: text("device_names").notNull(),
		fallbacks: text("fallbacks"),
		startedBy: text("started_by"),
		createdAt: createdAt(),
	},
	(table) => {
		const summary = [
			table.flowName,
			table.title,
			table.worktreePath,
			table.branch,
			table.baseRef,
			table.walkerId,
			table.deviceId,
			table.startedBy,
		] as const;
		return [
			index("run_projectId_createdAt_id_idx").on(
				table.projectId,
				table.createdAt,
				table.id,
				table.spaceId,
				...summary,
			),
			index("run_spaceId_createdAt_id_idx").on(
				table.spaceId,
				table.createdAt,
				table.id,
				table.projectId,
				...summary,
			),
		];
	},
);

export const runFacts = sqliteTable(
	"run_facts",
	{
		runId: text("run_id")
			.primaryKey()
			.references(() => run.id, { onDelete: "cascade" }),
		version: integer("version").notNull(),
		status: text("status").notNull(),
		lastAt: integer("last_at"),
		wakeAt: integer("wake_at"),
		test: integer("test", { mode: "boolean" }).notNull(),
		facts: text("facts").notNull(),
		openParts: integer("open_parts"),
		changeSeq: integer("change_seq").notNull().default(0),
	},
	(table) => [
		index("run_facts_status_idx").on(table.status),
		index("run_facts_changeSeq_idx").on(table.changeSeq),
		index("run_facts_openParts_idx").on(table.openParts),
	],
);

export const runFactsFilled = sqliteTable("run_facts_filled", {
	version: integer("version").primaryKey(),
});

export const sessionCostCorrected = sqliteTable("session_cost_corrected", {
	id: integer("id").primaryKey(),
	through: integer("through").notNull(),
	correctedAt: integer("corrected_at"),
});

export const step = sqliteTable(
	"step",
	{
		id: text("id").primaryKey(),
		spaceId: spaceId(),
		runId: text("run_id")
			.notNull()
			.references(() => run.id),
		nodeId: text("node_id").notNull(),
		nodeType: text("node_type").notNull(),
		visit: integer("visit").notNull(),
		transcriptPath: text("transcript_path").notNull(),
		deviceId: text("device_id").notNull(),
		createdAt: createdAt(),
	},
	(table) => [index("step_runId_idx").on(table.runId)],
);

export const agentSession = sqliteTable(
	"agent_session",
	{
		id: text("id").primaryKey(),
		spaceId: spaceId(),
		runId: text("run_id")
			.notNull()
			.references(() => run.id),
		stepId: text("step_id")
			.notNull()
			.references(() => step.id),
		harnessSessionId: text("harness_session_id"),
		createdAt: createdAt(),
	},
	(table) => [
		index("agent_session_runId_idx").on(table.runId),
		index("agent_session_stepId_idx").on(table.stepId),
	],
);

export const event = sqliteTable(
	"event",
	{
		seq: integer("seq").primaryKey({ autoIncrement: true }),
		spaceId: spaceId(),
		runId: text("run_id"),
		stepId: text("step_id"),
		sessionId: text("session_id"),
		type: text("type").notNull(),
		payload: text("payload").notNull().default("{}"),
		at: createdAt(),
		walkerId: text("walker_id").notNull(),
		walkerSeq: integer("walker_seq").notNull(),
	},
	(table) => [
		index("event_runId_idx").on(table.runId),
		index("event_spaceId_idx").on(table.spaceId),
		index("event_type_seq_idx").on(table.type, table.seq),
		index("event_stepId_idx").on(table.stepId),
		uniqueIndex("event_walkerId_walkerSeq_idx").on(
			table.walkerId,
			table.walkerSeq,
		),
		index("event_run_spaceId_walkerId_walkerSeq_idx")
			.on(table.spaceId, table.walkerId, table.walkerSeq)
			.where(sql`${table.runId} is not null`),
	],
);

export const sessionSpend = sqliteTable("session_spend", {
	sessionId: text("session_id").primaryKey(),
	spaceId: text("space_id").notNull(),
	runId: text("run_id").notNull(),
	stepId: text("step_id").notNull(),
	walkerId: text("walker_id").notNull(),
	spent: text("spent").notNull(),
	at: integer("at").notNull(),
});

export const walkerTop = sqliteTable("walker_top", {
	walkerId: text("walker_id").primaryKey(),
	walkerSeq: integer("walker_seq").notNull(),
});

export const scheduleBook = sqliteTable("schedule_book", {
	id: integer("id").primaryKey(),
	through: integer("through").notNull(),
	book: text("book").notNull(),
});

export const keptVariable = sqliteTable(
	"kept_variable",
	{
		spaceId: spaceId(),
		projectId: text("project_id")
			.notNull()
			.references(() => project.id),
		flowName: text("flow_name").notNull(),
		name: text("name").notNull(),
		value: text("value").notNull(),
		runId: text("run_id").notNull(),
		stepId: text("step_id").notNull(),
		updatedAt: updatedAt(),
	},
	(table) => [
		primaryKey({ columns: [table.projectId, table.flowName, table.name] }),
		index("kept_variable_spaceId_idx").on(table.spaceId),
	],
);

export const nodeMemory = sqliteTable(
	"node_memory",
	{
		spaceId: spaceId(),
		projectId: text("project_id")
			.notNull()
			.references(() => project.id),
		rootFlow: text("root_flow").notNull(),
		nodePath: text("node_path").notNull(),
		scope: text("scope").notNull(),
		itemKey: text("item_key").notNull(),
		hash: text("hash"),
		value: text("value"),
		runId: text("run_id").notNull(),
		stepId: text("step_id").notNull(),
		updatedAt: updatedAt(),
	},
	(table) => [
		primaryKey({
			columns: [
				table.projectId,
				table.rootFlow,
				table.nodePath,
				table.scope,
				table.itemKey,
			],
		}),
		index("node_memory_spaceId_idx").on(table.spaceId),
		index("node_memory_node_idx").on(
			table.projectId,
			table.rootFlow,
			table.nodePath,
			table.updatedAt,
		),
	],
);

export const runLease = sqliteTable(
	"run_lease",
	{
		spaceId: spaceId(),
		name: text("name").notNull(),
		runId: text("run_id").notNull(),
		runTitle: text("run_title").notNull(),
		walkerId: text("walker_id").notNull(),
		takenAt: integer("taken_at", { mode: "timestamp_ms" }).notNull(),
		expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
		ttlMs: integer("ttl_ms").notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.spaceId, table.name] }),
		index("run_lease_runId_idx").on(table.runId),
	],
);
