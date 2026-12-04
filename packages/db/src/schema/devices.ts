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

export const device = sqliteTable(
	"device",
	{
		id: text("id").primaryKey(),
		name: text("name").notNull(),
		platform: text("platform").notNull(),
		homeHost: text("home_host"),
		lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" }),
		ownerId: text("owner_id"),
		dev: integer("dev", { mode: "boolean" }).notNull().default(false),
		machine: text("machine"),
		self: integer("self", { mode: "boolean" }).notNull().default(false),
		createdAt: createdAt(),
		revokedAt: integer("revoked_at", { mode: "timestamp_ms" }),
	},
	(table) => [
		uniqueIndex("device_self_idx").on(table.self).where(sql`${table.self} = 1`),
	],
);

export const hostLink = sqliteTable(
	"host_link",
	{
		hostId: text("host_id").primaryKey(),
		name: text("name").notNull(),
		addresses: text("addresses").notNull(),
		certificate: text("certificate"),
		fingerprint: text("fingerprint"),
		role: text("role", { enum: ["home", "guest"] }).notNull(),
		personId: text("person_id").notNull(),
		keyStore: text("key_store", { enum: ["keychain", "file"] }).notNull(),
		createdAt: createdAt(),
		revokedAt: integer("revoked_at", { mode: "timestamp_ms" }),
	},
	(table) => [
		uniqueIndex("host_link_home_idx")
			.on(table.role)
			.where(sql`${table.role} = 'home'`),
	],
);

export const hostSpace = sqliteTable("host_space", {
	spaceId: text("space_id").primaryKey(),
	hostId: text("host_id").notNull(),
	name: text("name").notNull(),
	role: text("role").notNull(),
	personal: integer("personal", { mode: "boolean" }).notNull().default(false),
	leftAt: integer("left_at", { mode: "timestamp_ms" }),
	updatedAt: updatedAt(),
});

export const syncCursor = sqliteTable(
	"sync_cursor",
	{
		hostId: text("host_id").notNull(),
		spaceId: text("space_id").notNull(),
		walkerId: text("walker_id").notNull(),
		walkerSeq: integer("walker_seq").notNull(),
		updatedAt: updatedAt(),
	},
	(table) => [
		primaryKey({ columns: [table.hostId, table.spaceId, table.walkerId] }),
	],
);

export const runCommand = sqliteTable(
	"run_command",
	{
		id: text("id").primaryKey(),
		spaceId: spaceId(),
		runId: text("run_id").notNull(),
		walkerId: text("walker_id").notNull(),
		kind: text("kind", {
			enum: [
				"gate.resolve",
				"signal.send",
				"run.stop",
				"run.move",
				"run.resume",
				"lease.release",
				"run.useful",
			],
		}).notNull(),
		payload: text("payload").notNull(),
		personId: text("person_id").notNull(),
		createdAt: createdAt(),
		doneAt: integer("done_at", { mode: "timestamp_ms" }),
		error: text("error"),
	},
	(table) => [
		index("run_command_walkerId_idx").on(table.walkerId),
		index("run_command_runId_idx").on(table.runId),
		index("run_command_open_walkerId_idx")
			.on(table.walkerId, table.createdAt)
			.where(sql`${table.doneAt} is null`),
		index("run_command_open_spaceId_idx")
			.on(table.spaceId, table.createdAt)
			.where(sql`${table.doneAt} is null`),
	],
);

export const spaceMerge = sqliteTable("space_merge", {
	fromSpace: text("from_space").primaryKey(),
	hostId: text("host_id").notNull(),
	personId: text("person_id").notNull(),
	state: text("state", {
		enum: ["planned", "mapped", "moved", "pushed"],
	}).notNull(),
	toSpace: text("to_space"),
	projectMap: text("project_map"),
	personMap: text("person_map"),
	joined: text("joined").notNull().default("[]"),
	backup: text("backup").notNull(),
	createdAt: createdAt(),
	updatedAt: updatedAt(),
});

export const spaceSplit = sqliteTable("space_split", {
	toSpace: text("to_space").primaryKey(),
	fromSpace: text("from_space").notNull(),
	hostId: text("host_id").notNull(),
	hostName: text("host_name").notNull(),
	personId: text("person_id").notNull(),
	hostPersonId: text("host_person_id").notNull(),
	state: text("state", { enum: ["planned", "moved", "done"] }).notNull(),
	projects: text("projects"),
	runs: integer("runs").notNull().default(0),
	unpinned: integer("unpinned").notNull().default(0),
	paused: text("paused"),
	waiting: text("waiting"),
	backup: text("backup").notNull(),
	createdAt: createdAt(),
	updatedAt: updatedAt(),
});

export const personalSecret = sqliteTable(
	"personal_secret",
	{
		ownerId: text("owner_id").notNull(),
		name: text("name").notNull(),
		ciphertext: text("ciphertext").notNull(),
		iv: text("iv").notNull(),
		setAt: integer("set_at", { mode: "timestamp_ms" }).notNull(),
		setBy: text("set_by"),
	},
	(table) => [primaryKey({ columns: [table.ownerId, table.name] })],
);

export const projectSecret = sqliteTable(
	"project_secret",
	{
		spaceId: spaceId(),
		projectId: text("project_id").notNull(),
		name: text("name").notNull(),
		ciphertext: text("ciphertext").notNull(),
		iv: text("iv").notNull(),
		setAt: integer("set_at", { mode: "timestamp_ms" }).notNull(),
		setBy: text("set_by"),
	},
	(table) => [primaryKey({ columns: [table.projectId, table.name] })],
);

export const spaceSecret = sqliteTable(
	"space_secret",
	{
		spaceId: spaceId(),
		name: text("name").notNull(),
		ciphertext: text("ciphertext").notNull(),
		iv: text("iv").notNull(),
		setAt: integer("set_at", { mode: "timestamp_ms" }).notNull(),
		setBy: text("set_by"),
	},
	(table) => [primaryKey({ columns: [table.spaceId, table.name] })],
);
