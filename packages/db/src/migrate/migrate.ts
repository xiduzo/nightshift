import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { now } from "@nightshift/time";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/libsql/migrator";

import { copyDatabase, type Database } from "../client";

export const migrationsFolder = fileURLToPath(
	new URL("./migrations", import.meta.url),
);

const LEFT_SPACES = "20261126093041_host_space_left";

const RUN_END_CODES = "20261127112537_run_end_codes";

const NO_HOST_SPACES = "20261127203029_host_space_no_host";

const KNOWN_ANSWER_COSTS = "20261201211620_answer_cost_known";

const RUN_DEVICE_NAMES = "20261025130701_run_device_names";

const RUN_SHAPE = "20261201230029_run_current_shape";

const PARK_END_REASON = "20261202070000_park_end_reason";

const CHECKPOINTS = "20261016155422_langgraph_checkpoints";

const CONFIG_TABLES = "20261202080000_device_config_gone";

const RUN_PLAN = "20261202080100_run_plan_required";

const MERGE_LATE = "20261202080200_merge_late_gone";

const SETTINGS_SHAPE = "20261202080300_notification_settings_current";

const FLOW_COPY = "20261205233336_flow_copy";

const SESSION_SPEND = "20261208192337_session_spend_live";

const REPLACED_TABLES = [
	"setting",
	"connection",
	"cli_tool",
	"agent_profile",
	"secret",
] as const;

const HELP_AGENTS =
	"'builder', 'improver', 'explainer', 'field-writer', 'learner'";

const AGENT_ENTRIES =
	"'run.why', 'run.improve', 'spend.saving', 'flow.improve', 'flow.move', 'flow.build', 'field.suggest'";

export async function migrateDb(
	db: Database,
	options: { migrationsFolder?: string } = {},
): Promise<void> {
	const folder = options.migrationsFolder ?? migrationsFolder;
	const before = await appliedMigrations(db);
	const ahead = (migration: string) =>
		!before.has(migration) && existsSync(join(folder, migration));
	const endCodes = before.has(RUN_END_CODES)
		? null
		: await eventsWithoutCodes(db);
	const noHost =
		before.has(NO_HOST_SPACES) || !before.has(LEFT_SPACES)
			? 0
			: await leftWithoutHost(db);
	const unknownAnswers = before.has(KNOWN_ANSWER_COSTS)
		? 0
		: await answerCostsUnknown(db);
	const runsBefore = before.has(RUN_PLAN) ? 0 : await runCount(db);
	const runsKnown = runsBefore > 0 && before.has(RUN_DEVICE_NAMES);
	const olderRuns = !ahead(RUN_SHAPE)
		? 0
		: runsKnown
			? await runsOfOlderShape(db, folder)
			: runsBefore;
	const devicelessRuns =
		runsKnown && ahead(RUN_PLAN)
			? await countRows(
					db,
					!ahead(RUN_SHAPE)
						? selectionOf(folder, RUN_PLAN)
						: `${selectionOf(folder, RUN_PLAN)} EXCEPT ${selectionOf(folder, RUN_SHAPE)}`,
				)
			: 0;
	const placements = runsKnown
		? await countWhere(db, "run", "placements", "placements IS NOT NULL")
		: 0;
	const olderParks =
		!ahead(PARK_END_REASON) || !before.has(CHECKPOINTS)
			? 0
			: await threadsOfOlderParks(db, folder);
	const configRows = before.has(CONFIG_TABLES)
		? 0
		: await replacedConfigRows(db);
	const lateMerges = before.has(MERGE_LATE)
		? 0
		: await countWhere(db, "space_merge", "late", "late IS NOT NULL");
	const olderSettings =
		!ahead(SETTINGS_SHAPE) ||
		!(await hasColumn(db, "notification_settings", "push_urgencies"))
			? 0
			: await rowsSelectedBy(db, folder, SETTINGS_SHAPE);
	const flowCopies =
		ahead(FLOW_COPY) && (await hasColumn(db, "run", "flow"))
			? await runFlowCopies(db)
			: null;
	const spends = ahead(SESSION_SPEND) ? await spendEvents(db) : null;
	const copyName = (
		[
			[endCodes && endCodes.ends + endCodes.removals > 0, "run-end-codes"],
			[noHost > 0, "host-space-no-host"],
			[unknownAnswers > 0, "answer-cost-known"],
			[olderRuns > 0, "run-current-shape"],
			[olderParks > 0, "park-end-reason"],
			[configRows > 0, "device-config-gone"],
			[devicelessRuns > 0 || placements > 0, "run-plan-required"],
			[lateMerges > 0, "merge-late-gone"],
			[olderSettings > 0, "notification-settings-current"],
			[
				flowCopies !== null && flowCopies.runs + flowCopies.prompts > 0,
				"flow-copy",
			],
			[spends !== null && spends.events > 0, "session-spend-live"],
		] as const
	).find(([needed]) => needed)?.[1];
	const copy = copyName ? await copyBeside(db, copyName) : null;
	await migrate(db, {
		migrationsFolder: folder,
	});
	const after = await appliedMigrations(db);
	if (endCodes && copy !== null && after.has(RUN_END_CODES)) {
		console.info(
			`Migration ${RUN_END_CODES}: gave ${endCodes.ends} run ends their code and took who removed them out of ${endCodes.removals} removals of run files. The copy of the database: ${copy}`,
		);
	}
	if (noHost > 0 && copy !== null && after.has(NO_HOST_SPACES)) {
		console.info(
			`Migration ${NO_HOST_SPACES}: removed ${noHost} host_space rows of Spaces this computer left that name no Host. These Spaces stay on this computer and do not come back from a Host. The copy of the database: ${copy}`,
		);
	}
	if (unknownAnswers > 0 && copy !== null && after.has(KNOWN_ANSWER_COSTS)) {
		console.info(
			`Migration ${KNOWN_ANSWER_COSTS}: removed ${unknownAnswers} answer_cost rows of an agent or a place this version does not know. The copy of the database: ${copy}`,
		);
	}
	const removedRuns =
		runsBefore > 0 && after.has(RUN_PLAN)
			? runsBefore - (await runCount(db))
			: 0;
	const removedDeviceless = runsKnown ? devicelessRuns : 0;
	const removedOlder = removedRuns - removedDeviceless;
	if (removedOlder > 0 && copy !== null) {
		console.info(
			`Migration ${RUN_SHAPE}: removed ${removedOlder} runs of an older shape, with their steps, sessions, events, commands, notifications, leases and checkpoints. The copy of the database: ${copy}`,
		);
	}
	if (olderParks > 0 && copy !== null && after.has(PARK_END_REASON)) {
		console.info(
			`Migration ${PARK_END_REASON}: removed the checkpoints of ${olderParks} runs that hold a park without an end reason. These runs resume from their log. The copy of the database: ${copy}`,
		);
	}
	if (configRows > 0 && copy !== null && after.has(CONFIG_TABLES)) {
		console.info(
			`Migration ${CONFIG_TABLES}: removed ${configRows} rows of the tables ${REPLACED_TABLES.join(", ")}. The Device document holds this configuration. The copy of the database: ${copy}`,
		);
	}
	if (
		(removedDeviceless > 0 || placements > 0) &&
		copy !== null &&
		after.has(RUN_PLAN)
	) {
		console.info(
			`Migration ${RUN_PLAN}: removed ${removedDeviceless} runs with a step that names no Device, with all of their rows, and the placements of ${placements} runs. The copy of the database: ${copy}`,
		);
	}
	if (lateMerges > 0 && copy !== null && after.has(MERGE_LATE)) {
		console.info(
			`Migration ${MERGE_LATE}: removed what ${lateMerges} merges kept of the Projects they moved after they were done. The copy of the database: ${copy}`,
		);
	}
	if (olderSettings > 0 && copy !== null && after.has(SETTINGS_SHAPE)) {
		console.info(
			`Migration ${SETTINGS_SHAPE}: removed the notification settings of ${olderSettings} persons, which had an older shape. They get the defaults. The copy of the database: ${copy}`,
		);
	}
	if (
		flowCopies &&
		(flowCopies.runs > 0 || flowCopies.prompts > 0) &&
		copy !== null &&
		after.has(FLOW_COPY)
	) {
		const moved = await flowCopiesMoved(db);
		console.info(
			`Migration ${FLOW_COPY}: moved the flow copies of ${flowCopies.runs} runs into ${moved.copies} stored copies, and ${moved.runs} runs point to them. Removed the prompt column of ${flowCopies.prompts} agent sessions. The SessionStarted event of ${flowCopies.prompts - flowCopies.promptsOnlyHere} of them holds the same prompt. The copy of the database: ${copy}`,
		);
	}
	if (
		spends &&
		spends.events > 0 &&
		copy !== null &&
		after.has(SESSION_SPEND)
	) {
		console.info(
			`Migration ${SESSION_SPEND}: removed ${spends.events} SessionUsage events of ${spends.sessions} agent sessions. A session keeps its spend in its SessionEnded event. ${spends.ends} of these events took the last spend so far, because they had no spend or no cost of their own. The copy of the database: ${copy}`,
		);
	}
	if (before.has(LEFT_SPACES) || !after.has(LEFT_SPACES)) return;
	const [added] = await db.all<{ rows: number; unknown: number | null }>(
		sql.raw(
			"SELECT count(*) AS rows, sum(host_id = '') AS unknown FROM host_space WHERE left_at IS NOT NULL",
		),
	);
	if (!added?.rows) return;
	console.info(
		`Migration ${LEFT_SPACES}: added ${added.rows} rows for Spaces this computer left (${added.unknown ?? 0} with no known Host).`,
	);
}

async function eventsWithoutCodes(
	db: Database,
): Promise<{ ends: number; removals: number }> {
	const [table] = await db.all<{ name: string }>(
		sql.raw(
			"SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'event'",
		),
	);
	if (!table) return { ends: 0, removals: 0 };
	const [found] = await db.all<{
		ends: number | null;
		removals: number | null;
	}>(
		sql.raw(
			"SELECT sum(type = 'RunEnded' AND coalesce(json_type(payload, '$.endReason'), 'null') = 'null') AS ends, sum(type = 'WorktreeRemoved' AND json_type(payload, '$.by') IS NOT NULL) AS removals FROM (SELECT type, payload FROM event WHERE type IN ('RunEnded', 'WorktreeRemoved') AND CASE WHEN NOT json_valid(payload) THEN 0 ELSE json_type(payload) = 'object' END)",
		),
	);
	return { ends: found?.ends ?? 0, removals: found?.removals ?? 0 };
}

async function spendEvents(
	db: Database,
): Promise<{ events: number; sessions: number; ends: number }> {
	if (!(await hasColumn(db, "event", "session_id"))) {
		return { events: 0, sessions: 0, ends: 0 };
	}
	await db.run(
		sql.raw(
			"CREATE TEMP TABLE spend_count (session_id text PRIMARY KEY, payload text NOT NULL)",
		),
	);
	try {
		await db.run(
			sql.raw(
				"INSERT INTO spend_count (session_id, payload) SELECT e.session_id, e.payload FROM event e JOIN (SELECT max(seq) AS seq FROM event WHERE type = 'SessionUsage' AND session_id IS NOT NULL GROUP BY session_id) AS latest ON latest.seq = e.seq WHERE json_valid(e.payload)",
			),
		);
		const [found] = await db.all<{
			events: number;
			sessions: number;
			ends: number | null;
		}>(
			sql.raw(
				"SELECT (SELECT count(*) FROM event WHERE type = 'SessionUsage') AS events, (SELECT count(*) FROM spend_count) AS sessions, (SELECT count(*) FROM event e WHERE e.type = 'SessionEnded' AND e.session_id IN (SELECT session_id FROM spend_count) AND json_valid(e.payload) AND ((coalesce(json_type(e.payload, '$.usage'), 'null') = 'null' AND json_type((SELECT payload FROM spend_count c WHERE c.session_id = e.session_id), '$.usage') = 'object') OR (coalesce(json_type(e.payload, '$.costUsd'), 'null') = 'null' AND json_type((SELECT payload FROM spend_count c WHERE c.session_id = e.session_id), '$.costUsd') IN ('integer', 'real')))) AS ends",
			),
		);
		return {
			events: found?.events ?? 0,
			sessions: found?.sessions ?? 0,
			ends: found?.ends ?? 0,
		};
	} finally {
		await db.run(sql.raw("DROP TABLE spend_count"));
	}
}
async function leftWithoutHost(db: Database): Promise<number> {
	const [found] = await db.all<{ rows: number }>(
		sql.raw(
			"SELECT count(*) AS rows FROM host_space WHERE left_at IS NOT NULL AND host_id = ''",
		),
	);
	return found?.rows ?? 0;
}

async function answerCostsUnknown(db: Database): Promise<number> {
	const [table] = await db.all<{ name: string }>(
		sql.raw(
			"SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'answer_cost'",
		),
	);
	if (!table) return 0;
	const [found] = await db.all<{ rows: number }>(
		sql.raw(
			`SELECT count(*) AS rows FROM answer_cost WHERE agent NOT IN (${HELP_AGENTS}) OR (entry IS NOT NULL AND entry NOT IN (${AGENT_ENTRIES}))`,
		),
	);
	return found?.rows ?? 0;
}

async function runCount(db: Database): Promise<number> {
	const [table] = await db.all<{ name: string }>(
		sql.raw(
			"SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'run'",
		),
	);
	if (!table) return 0;
	const [found] = await db.all<{ rows: number }>(
		sql.raw("SELECT count(*) AS rows FROM run"),
	);
	return found?.rows ?? 0;
}

async function runFlowCopies(
	db: Database,
): Promise<{ runs: number; prompts: number; promptsOnlyHere: number }> {
	const [found] = await db.all<{
		prompts: number;
		onlyHere: number | null;
	}>(
		sql.raw(
			"SELECT count(*) AS prompts, sum(NOT EXISTS (SELECT 1 FROM event WHERE event.run_id = agent_session.run_id AND event.step_id = agent_session.step_id AND event.session_id = agent_session.id AND event.type = 'SessionStarted' AND json_valid(event.payload) AND json_extract(event.payload, '$.prompt') IS agent_session.prompt)) AS onlyHere FROM agent_session",
		),
	);
	return {
		runs: await runCount(db),
		prompts: found?.prompts ?? 0,
		promptsOnlyHere: found?.onlyHere ?? 0,
	};
}

async function flowCopiesMoved(
	db: Database,
): Promise<{ copies: number; runs: number }> {
	const [found] = await db.all<{ copies: number; runs: number }>(
		sql.raw(
			"SELECT (SELECT count(*) FROM flow_copy) AS copies, (SELECT count(*) FROM run JOIN flow_copy f ON f.hash = run.flow_hash JOIN flow_copy b ON b.hash = run.body_flows_hash) AS runs",
		),
	);
	return { copies: found?.copies ?? 0, runs: found?.runs ?? 0 };
}

async function hasColumn(
	db: Database,
	table: string,
	column: string,
): Promise<boolean> {
	const columns = await db.all<{ name: string }>(
		sql.raw(`PRAGMA table_info(\`${table}\`)`),
	);
	return columns.some((each) => each.name === column);
}

async function countWhere(
	db: Database,
	table: string,
	column: string,
	where: string,
): Promise<number> {
	if (!(await hasColumn(db, table, column))) return 0;
	const [found] = await db.all<{ rows: number }>(
		sql.raw(`SELECT count(*) AS rows FROM ${table} WHERE ${where}`),
	);
	return found?.rows ?? 0;
}

async function replacedConfigRows(db: Database): Promise<number> {
	let rows = 0;
	for (const table of REPLACED_TABLES) {
		if (!(await hasColumn(db, table, "updated_at"))) continue;
		const [found] = await db.all<{ rows: number }>(
			sql.raw(`SELECT count(*) AS rows FROM ${table}`),
		);
		rows += found?.rows ?? 0;
	}
	return rows;
}

function runsOfOlderShape(db: Database, folder: string): Promise<number> {
	return rowsSelectedBy(db, folder, RUN_SHAPE);
}

function threadsOfOlderParks(db: Database, folder: string): Promise<number> {
	return rowsSelectedBy(db, folder, PARK_END_REASON);
}

function rowsSelectedBy(
	db: Database,
	folder: string,
	migration: string,
): Promise<number> {
	return countRows(db, selectionOf(folder, migration));
}

function selectionOf(folder: string, migration: string): string {
	const statement = readFileSync(
		join(folder, migration, "migration.sql"),
		"utf8",
	).split("--> statement-breakpoint")[0] as string;
	return statement.slice(statement.indexOf("SELECT")).replace(/;\s*$/, "");
}

async function countRows(db: Database, selection: string): Promise<number> {
	const [found] = await db.all<{ rows: number }>(
		sql.raw(`SELECT count(*) AS rows FROM (${selection})`),
	);
	return found?.rows ?? 0;
}

async function copyBeside(db: Database, before: string): Promise<string> {
	if (db.$client.protocol !== "file") {
		return copyDatabase(db, "backups", before, now());
	}
	const [main] = await db.all<{ name: string; file: string | null }>(
		sql.raw("PRAGMA database_list"),
	);
	if (!main?.file) return "none, the database is in memory";
	return copyDatabase(db, join(dirname(main.file), "backups"), before, now());
}

async function appliedMigrations(db: Database): Promise<Set<string>> {
	const [table] = await db.all<{ name: string }>(
		sql.raw(
			"SELECT name FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'",
		),
	);
	if (!table) return new Set();
	const rows = await db.all<{ name: string | null }>(
		sql.raw("SELECT name FROM __drizzle_migrations"),
	);
	return new Set(rows.flatMap((row) => (row.name ? [row.name] : [])));
}
