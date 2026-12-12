import { afterEach, describe, expect, spyOn, test } from "bun:test";
import {
	cpSync,
	existsSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql } from "drizzle-orm";

import { createDb, type Database } from "../client";
import { migrateDb, migrationsFolder } from "./migrate";

const roots: string[] = [];

afterEach(() => {
	for (const root of roots.splice(0)) {
		rmSync(root, { recursive: true, force: true });
	}
});

async function databaseBefore(before: string): Promise<Database> {
	const root = mkdtempSync(join(tmpdir(), "nightshift-migrate-"));
	roots.push(root);
	const older = join(root, "migrations");
	for (const name of readdirSync(migrationsFolder).sort()) {
		if (name.endsWith(before)) break;
		cpSync(join(migrationsFolder, name), join(older, name), {
			recursive: true,
		});
	}
	const db = createDb({ DATABASE_URL: `file:${join(root, "nightshift.db")}` });
	await migrateDb(db, { migrationsFolder: older });
	return db;
}

function migrationsThrough(last: string): string {
	const root = mkdtempSync(join(tmpdir(), "nightshift-migrations-"));
	roots.push(root);
	for (const name of readdirSync(migrationsFolder).sort()) {
		cpSync(join(migrationsFolder, name), join(root, name), { recursive: true });
		if (name.endsWith(last)) break;
	}
	return root;
}

const rows = <T extends Record<string, unknown>>(db: Database, query: string) =>
	db.all<T>(sql.raw(query)) as Promise<T[]>;

describe("migration devices_clones_walkers", () => {
	test("carries projects, runs, steps and events forward onto this computer", async () => {
		const db = await databaseBefore("devices_clones_walkers");
		for (const statement of [
			"INSERT INTO project (id, name, repo_path) VALUES ('p1', 'repo', '/work/repo')",
			"INSERT INTO project (id, name, repo_path, removed_at) VALUES ('p2', 'old', '/work/old', 1)",
			"INSERT INTO run (id, project_id, flow, title, worktree_path, branch, base_ref) VALUES ('r1', 'p1', '{}', 'Run', '/work/repo.nightshift/r1', 'nightshift/r1', 'main')",
			"INSERT INTO step (id, run_id, node_id, node_type, visit, transcript_path) VALUES ('s1', 'r1', 'build', 'agent', 1, '/t/s1.ndjson')",
			"INSERT INTO event (type, payload) VALUES ('ProjectAdded', '{}')",
			"INSERT INTO event (run_id, type) VALUES ('r1', 'RunStarted')",
			"INSERT INTO event (run_id, step_id, type) VALUES ('r1', 's1', 'StepStarted')",
		]) {
			await db.run(sql.raw(statement));
		}

		await migrateDb(db, {
			migrationsFolder: migrationsThrough("devices_clones_walkers"),
		});

		const devices = await rows<{
			id: string;
			name: string;
			platform: string;
			self: number;
		}>(db, "SELECT id, name, platform, self FROM device");
		expect(devices).toHaveLength(1);
		const self = devices[0] as (typeof devices)[number];
		expect(self.self).toBe(1);
		expect(self.id).toMatch(
			/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
		);

		expect(
			await rows(
				db,
				"SELECT id, name, remote, removed_at FROM project ORDER BY id",
			),
		).toEqual([
			{ id: "p1", name: "repo", remote: null, removed_at: null },
			{ id: "p2", name: "old", remote: null, removed_at: 1 },
		]);
		expect(
			await rows(
				db,
				"SELECT project_id, device_id, path FROM clone ORDER BY project_id",
			),
		).toEqual([
			{ project_id: "p1", device_id: self.id, path: "/work/repo" },
			{ project_id: "p2", device_id: self.id, path: "/work/old" },
		]);
		expect(await rows(db, "SELECT id, walker_id FROM run")).toEqual([
			{ id: "r1", walker_id: self.id },
		]);
		expect(await rows(db, "SELECT id, device_id FROM step")).toEqual([
			{ id: "s1", device_id: self.id },
		]);
		expect(
			await rows(
				db,
				"SELECT seq, run_id, type, walker_id, walker_seq FROM event ORDER BY seq",
			),
		).toEqual([
			{
				seq: 1,
				run_id: null,
				type: "ProjectAdded",
				walker_id: self.id,
				walker_seq: 1,
			},
			{
				seq: 2,
				run_id: "r1",
				type: "RunStarted",
				walker_id: self.id,
				walker_seq: 2,
			},
			{
				seq: 3,
				run_id: "r1",
				type: "StepStarted",
				walker_id: self.id,
				walker_seq: 3,
			},
		]);
		expect(await rows(db, "PRAGMA foreign_key_check")).toEqual([]);

		const info = spyOn(console, "info").mockImplementation(() => {});
		await migrateDb(db);
		info.mockRestore();
		await db.run(
			sql.raw(
				`INSERT INTO event (space_id, type, walker_id, walker_seq) VALUES ('s', 'ProjectRemoved', '${self.id}', 4)`,
			),
		);
		expect(
			await rows(db, "SELECT seq FROM event WHERE type = 'ProjectRemoved'"),
		).toEqual([{ seq: 4 }]);
	});

	test("a new database gets its own Device row", async () => {
		const root = mkdtempSync(join(tmpdir(), "nightshift-migrate-"));
		roots.push(root);
		const db = createDb({ DATABASE_URL: `file:${join(root, "fresh.db")}` });
		await migrateDb(db, {
			migrationsFolder: migrationsThrough("devices_clones_walkers"),
		});
		expect(
			await rows(db, "SELECT count(*) AS n FROM device WHERE self = 1"),
		).toEqual([{ n: 1 }]);
	});
});

describe("migration spaces", () => {
	const personalOf = (db: Database, userId: string) =>
		rows<{ id: string; name: string; personal: number; role: string }>(
			db,
			`SELECT organization.id, organization.name, organization.personal, member.role FROM organization JOIN member ON member.organization_id = organization.id WHERE member.user_id = '${userId}'`,
		);

	test("puts every row in the personal Space of this computer's Person", async () => {
		const db = await databaseBefore("spaces");
		for (const statement of [
			"INSERT INTO user (id, name, email) VALUES ('u1', 'Ada', 'ada@example.com')",
			"INSERT INTO user (id, name, email, created_at) VALUES ('u2', 'Bob', 'bob@example.com', 9999999999999)",
			"INSERT INTO session (id, expires_at, token, updated_at, user_id) VALUES ('se1', 9999999999999, 't1', 1, 'u2')",
			"INSERT INTO project (id, name) VALUES ('p1', 'repo')",
			"INSERT INTO clone (id, project_id, device_id, path) SELECT 'c1', 'p1', id, '/work/repo' FROM device WHERE self = 1",
			"INSERT INTO run (id, project_id, flow, title, worktree_path, branch, base_ref, walker_id) VALUES ('r1', 'p1', '{}', 'Run', '/w', 'b', 'main', 'd')",
			"INSERT INTO step (id, run_id, node_id, node_type, visit, transcript_path) VALUES ('s1', 'r1', 'build', 'agent', 1, '/t/s1.ndjson')",
			"INSERT INTO agent_session (id, run_id, step_id, prompt) VALUES ('a1', 'r1', 's1', 'Go')",
			"INSERT INTO event (type, payload, walker_id, walker_seq) VALUES ('ProjectAdded', '{}', 'd', 1)",
			"INSERT INTO event (run_id, type, walker_id, walker_seq) VALUES ('r1', 'RunStarted', 'd', 2)",
		]) {
			await db.run(sql.raw(statement));
		}

		await migrateDb(db, { migrationsFolder: migrationsThrough("spaces") });

		expect(
			await rows(db, "SELECT owner_id FROM device WHERE self = 1"),
		).toEqual([{ owner_id: "u1" }]);
		const [ada] = await personalOf(db, "u1");
		expect(ada).toMatchObject({ name: "Personal", personal: 1, role: "owner" });
		const [bob] = await personalOf(db, "u2");
		expect(bob).toMatchObject({ personal: 1, role: "owner" });
		expect(bob?.id).not.toBe(ada?.id);
		expect(
			await rows(db, "SELECT active_organization_id AS space FROM session"),
		).toEqual([{ space: bob?.id }]);

		for (const table of [
			"project",
			"clone",
			"run",
			"step",
			"agent_session",
			"event",
		]) {
			expect(
				await rows(db, `SELECT DISTINCT space_id AS space FROM ${table}`),
			).toEqual([{ space: ada?.id }]);
		}
		expect(await rows(db, "SELECT count(*) AS n FROM event")).toEqual([
			{ n: 2 },
		]);
		expect(await rows(db, "PRAGMA foreign_key_check")).toEqual([]);
	});

	test("a database without an account gets the Person of this computer", async () => {
		const root = mkdtempSync(join(tmpdir(), "nightshift-migrate-"));
		roots.push(root);
		const db = createDb({ DATABASE_URL: `file:${join(root, "fresh.db")}` });
		await migrateDb(db, { migrationsFolder: migrationsThrough("spaces") });
		const [owner] = await rows<{ id: string; email: string }>(
			db,
			"SELECT user.id, user.email FROM user JOIN device ON device.owner_id = user.id WHERE device.self = 1",
		);
		expect(owner?.email).toBe("local@nightshift.invalid");
		expect(await personalOf(db, owner?.id ?? "")).toHaveLength(1);
	});
});

describe("migration members", () => {
	test("makes this computer's Person the Host admin and the starter of its runs", async () => {
		const db = await databaseBefore("members");
		for (const statement of [
			"INSERT INTO user (id, name, email, created_at) VALUES ('u2', 'Bob', 'bob@example.com', 9999999999999)",
			"INSERT INTO project (id, space_id, name) VALUES ('p1', 's', 'repo')",
			"INSERT INTO run (id, space_id, project_id, flow, title, worktree_path, branch, base_ref, walker_id) VALUES ('r1', 's', 'p1', '{}', 'Run', '/w', 'b', 'main', 'd')",
			"INSERT INTO run (id, space_id, project_id, flow, title, worktree_path, branch, base_ref, walker_id) VALUES ('r2', 's', 'p1', '{}', 'Nightly', '/w2', 'b2', 'main', 'd')",
			`INSERT INTO event (run_id, space_id, type, payload, walker_id, walker_seq) VALUES ('r2', 's', 'RunStarted', '{"trigger":{"kind":"schedule","scheduleId":"n","at":1}}', 'd', 1)`,
		]) {
			await db.run(sql.raw(statement));
		}

		await migrateDb(db, { migrationsFolder: migrationsThrough("members") });

		const [owner] = await rows<{ id: string }>(
			db,
			"SELECT owner_id AS id FROM device WHERE self = 1",
		);
		expect(
			await rows(db, "SELECT id, role FROM user ORDER BY created_at"),
		).toEqual([
			{ id: owner?.id, role: "admin" },
			{ id: "u2", role: "user" },
		]);
		expect(
			await rows(db, "SELECT id, started_by FROM run ORDER BY id"),
		).toEqual([
			{ id: "r1", started_by: owner?.id },
			{ id: "r2", started_by: null },
		]);
	});
});

describe("migration run_starters", () => {
	test("gives the runs this computer walks without a starter its Person, as the Host of their Space knows them", async () => {
		const db = await databaseBefore("run_starters");
		const [self] = await rows<{ id: string; ownerId: string }>(
			db,
			"SELECT id, owner_id AS ownerId FROM device WHERE self = 1",
		);
		const run = (id: string, space: string, walker: string, by: string) =>
			`INSERT INTO run (id, space_id, project_id, flow, title, worktree_path, branch, base_ref, walker_id, started_by) VALUES ('${id}', '${space}', 'p1', '{}', 'Run', '/w/${id}', 'b-${id}', 'main', '${walker}', ${by})`;
		for (const statement of [
			"INSERT INTO project (id, space_id, name) VALUES ('p1', 's', 'repo')",
			"INSERT INTO host_link (host_id, name, addresses, role, person_id, key_store) VALUES ('h1', 'studio', '[]', 'home', 'person-on-host', 'file')",
			"INSERT INTO host_space (space_id, host_id, name, role) VALUES ('team', 'h1', 'Team', 'member')",
			run("scheduled", "s", self?.id ?? "", "NULL"),
			run("in-team", "team", self?.id ?? "", "NULL"),
			run("elsewhere", "s", "another-device", "NULL"),
			run("started", "s", self?.id ?? "", "'u2'"),
		]) {
			await db.run(sql.raw(statement));
		}

		await migrateDb(db, {
			migrationsFolder: migrationsThrough("run_starters"),
		});

		expect(
			await rows(db, "SELECT id, started_by FROM run ORDER BY id"),
		).toEqual([
			{ id: "elsewhere", started_by: null },
			{ id: "in-team", started_by: "person-on-host" },
			{ id: "scheduled", started_by: self?.ownerId },
			{ id: "started", started_by: "u2" },
		]);
	});
});

describe("migration run_device_names", () => {
	test("gives each run the names of its Devices this computer knows: its own and the ones its nodes name", async () => {
		const db = await databaseBefore("run_device_names");
		const [self] = await rows<{ id: string; name: string }>(
			db,
			"SELECT id, name FROM device WHERE self = 1",
		);
		const run = (id: string, device: string, placements: string) =>
			`INSERT INTO run (id, space_id, project_id, flow, title, worktree_path, branch, base_ref, walker_id, device_id, placements) VALUES ('${id}', 's', 'p1', '{}', 'Run', '/w/${id}', 'b-${id}', 'main', '${self?.id}', ${device}, ${placements})`;
		for (const statement of [
			"INSERT INTO project (id, space_id, name) VALUES ('p1', 's', 'repo')",
			"INSERT INTO device (id, name, platform) VALUES ('d-b', 'studio-b', 'linux')",
			"INSERT INTO device (id, name, platform) VALUES ('d-c', 'hetzner-1', 'linux')",
			run("before-placement", "NULL", "NULL"),
			run("on-b", "'d-b'", "NULL"),
			run("named", "'d-b'", `'{"hetzner-1":"d-c","gone":"d-x"}'`),
			run("unknown", "'d-x'", "'not json'"),
		]) {
			await db.run(sql.raw(statement));
		}

		await migrateDb(db, {
			migrationsFolder: migrationsThrough("run_device_names"),
		});

		const named = await rows<{ id: string; device_names: string }>(
			db,
			"SELECT id, device_names FROM run ORDER BY id",
		);
		expect(
			named.map((r) => [r.id, JSON.parse(r.device_names) as unknown]),
		).toEqual([
			["before-placement", { [self?.id ?? ""]: self?.name }],
			["named", { "d-b": "studio-b", "d-c": "hetzner-1" }],
			["on-b", { "d-b": "studio-b" }],
			["unknown", {}],
		]);
	});
});

describe("migration run_flow_revisions", () => {
	test("a run from before Flow revisions has none", async () => {
		const db = await databaseBefore("run_flow_revisions");
		for (const statement of [
			"INSERT INTO project (id, space_id, name) VALUES ('p1', 's', 'repo')",
			"INSERT INTO run (id, space_id, project_id, flow, title, worktree_path, branch, base_ref, walker_id) VALUES ('r1', 's', 'p1', '{}', 'Run', '/w/r1', 'b-r1', 'main', 'd1')",
		]) {
			await db.run(sql.raw(statement));
		}
		await migrateDb(db, {
			migrationsFolder: migrationsThrough("run_flow_revisions"),
		});
		expect(
			await rows(db, "SELECT flow_revision, body_flow_revisions FROM run"),
		).toEqual([{ flow_revision: null, body_flow_revisions: "{}" }]);
	});
});

describe("migration project_folder", () => {
	test("every project from before has a folder", async () => {
		const db = await databaseBefore("project_folder");
		await db.run(
			sql.raw(
				"INSERT INTO project (id, space_id, name, remote) VALUES ('p1', 's', 'app', 'github.com/acme/app')",
			),
		);
		await migrateDb(db);
		expect(await rows(db, "SELECT id, folder FROM project")).toEqual([
			{ id: "p1", folder: 1 },
		]);
	});
});

describe("migration answer_cost_shared", () => {
	test("each answer kept before gets a key of its own, as this computer's", async () => {
		const db = await databaseBefore("answer_cost_shared");
		for (const at of [1, 2]) {
			await db.run(
				sql.raw(
					`INSERT INTO answer_cost (space_id, person_id, agent, input_tokens, output_tokens, at) VALUES ('s', 'p', 'explainer', 1, 1, ${at})`,
				),
			);
		}
		await migrateDb(db);
		const kept = await rows<{
			key: string;
			device_id: string | null;
			host_seq: number | null;
			sent_at: number | null;
		}>(db, "SELECT key, device_id, host_seq, sent_at FROM answer_cost");
		expect(kept.map((row) => row.key.length)).toEqual([32, 32]);
		expect(new Set(kept.map((row) => row.key)).size).toBe(2);
		expect(kept.map(({ key: _, ...rest }) => rest)).toEqual([
			{ device_id: null, host_seq: null, sent_at: null },
			{ device_id: null, host_seq: null, sent_at: null },
		]);
	});
});

describe("migration membership_repair", () => {
	test("an existing merge and split keep every value, and the build before it goes on with the database", async () => {
		const db = await databaseBefore("membership_repair");
		const merge =
			"INSERT INTO space_merge (from_space, host_id, person_id, state, backup, project_map) VALUES";
		const split =
			"INSERT INTO space_split (to_space, from_space, host_id, host_name, person_id, host_person_id, state, backup, unpinned) VALUES";
		await db.run(sql.raw(`${merge} ('a', 'h', 'p', 'moved', '/b', '{}')`));
		await db.run(
			sql.raw(`${split} ('t', 'f', 'h', 'H', 'p', 'q', 'planned', '/b', 2)`),
		);
		const old = async () => ({
			merges: await rows(
				db,
				"SELECT from_space, host_id, person_id, state, to_space, project_map, person_map, joined, backup, created_at, updated_at FROM space_merge",
			),
			splits: await rows(
				db,
				"SELECT to_space, from_space, host_id, host_name, person_id, host_person_id, state, projects, runs, unpinned, backup, created_at, updated_at FROM space_split",
			),
		});
		const before = await old();

		await migrateDb(db, {
			migrationsFolder: migrationsThrough("membership_repair"),
		});

		expect(await old()).toEqual(before);
		expect(
			await rows(
				db,
				"SELECT late, paused, waiting FROM space_merge, space_split",
			),
		).toEqual([{ late: null, paused: null, waiting: null }]);

		const older = mkdtempSync(join(tmpdir(), "nightshift-migrate-"));
		roots.push(older);
		for (const name of readdirSync(migrationsFolder).sort()) {
			if (name.endsWith("membership_repair")) break;
			cpSync(join(migrationsFolder, name), join(older, name), {
				recursive: true,
			});
		}
		await db.run(
			sql.raw(
				`UPDATE space_merge SET late = '{"projectMap":{},"personMap":{}}'`,
			),
		);
		await migrateDb(db, { migrationsFolder: older });
		expect(await old()).toEqual(before);
		await db.run(sql.raw(`${merge} ('b', 'h', 'p', 'planned', '/b', '{}')`));
		await db.run(
			sql.raw(`${split} ('u', 'f', 'h', 'H', 'p', 'q', 'done', '/b', 0)`),
		);
		await db.run(sql.raw("UPDATE space_merge SET state = 'pushed'"));
		expect((await old()).merges).toHaveLength(2);
		await migrateDb(db, {
			migrationsFolder: migrationsThrough("membership_repair"),
		});
		expect((await old()).splits).toHaveLength(2);
	});
});

describe("migration host_space_left", () => {
	const seed = [
		"INSERT INTO organization (id, name, slug, created_at) VALUES ('own', 'Own', 'own-1a2b3c4d', 1)",
		"INSERT INTO organization (id, name, slug, created_at) VALUES ('kept', 'Kept', 'host-kept', 1)",
		"INSERT INTO host_space (space_id, host_id, name, role, personal, updated_at) VALUES ('kept', 'host-a', 'Kept there', 'member', 0, 5)",
		"INSERT INTO organization (id, name, slug, created_at) VALUES ('left-a', 'Left A', 'host-left-a', 1)",
		"INSERT INTO sync_cursor (host_id, space_id, walker_id, walker_seq) VALUES ('host-a', 'left-a', 'w1', 3)",
		"INSERT INTO sync_cursor (host_id, space_id, walker_id, walker_seq) VALUES ('host-a', 'left-a', 'w2', 4)",
		"INSERT INTO organization (id, name, slug, created_at) VALUES ('left-two', 'Left two', 'host-left-two', 1)",
		"INSERT INTO sync_cursor (host_id, space_id, walker_id, walker_seq) VALUES ('host-a', 'left-two', 'w1', 1)",
		"INSERT INTO sync_cursor (host_id, space_id, walker_id, walker_seq) VALUES ('host-b', 'left-two', 'w1', 1)",
		"INSERT INTO organization (id, name, slug, created_at) VALUES ('left-none', 'Left none', 'host-left-none', 1)",
	];
	const kept = (db: Database) =>
		rows<{
			space_id: string;
			host_id: string;
			name: string;
			role: string;
			personal: number;
			left: number;
		}>(
			db,
			"SELECT space_id, host_id, name, role, personal, left_at IS NOT NULL AS left FROM host_space ORDER BY space_id",
		);

	test("adds a left row for each Space a Host listed before, with its Host when one is known", async () => {
		const db = await databaseBefore("host_space_left");
		for (const statement of seed) await db.run(sql.raw(statement));
		const info = spyOn(console, "info").mockImplementation(() => {});
		const spaces = () => rows(db, "SELECT * FROM organization ORDER BY id");
		const spacesBefore = await spaces();
		const through = { migrationsFolder: migrationsThrough("host_space_left") };

		await migrateDb(db, through);

		expect(await kept(db)).toEqual([
			{
				space_id: "kept",
				host_id: "host-a",
				name: "Kept there",
				role: "member",
				personal: 0,
				left: 0,
			},
			{
				space_id: "left-a",
				host_id: "host-a",
				name: "Left A",
				role: "",
				personal: 0,
				left: 1,
			},
			{
				space_id: "left-none",
				host_id: "",
				name: "Left none",
				role: "",
				personal: 0,
				left: 1,
			},
			{
				space_id: "left-two",
				host_id: "",
				name: "Left two",
				role: "",
				personal: 0,
				left: 1,
			},
		]);
		expect(info).toHaveBeenCalledWith(
			"Migration 20261126093041_host_space_left: added 3 rows for Spaces this computer left (2 with no known Host).",
		);
		expect(await spaces()).toEqual(spacesBefore);

		info.mockClear();
		const again = readFileSync(
			join(migrationsFolder, "20261126093041_host_space_left", "migration.sql"),
			"utf8",
		).split("--> statement-breakpoint")[1] as string;
		const before = await kept(db);
		await db.run(sql.raw(again));
		await migrateDb(db, through);
		expect(await kept(db)).toEqual(before);
		expect(info).not.toHaveBeenCalled();
		info.mockRestore();
	});

	test("adds nothing to a database without such Spaces", async () => {
		const db = await databaseBefore("host_space_left");
		const info = spyOn(console, "info").mockImplementation(() => {});
		await migrateDb(db);
		expect(await kept(db)).toEqual([]);
		expect(info).not.toHaveBeenCalled();
		info.mockRestore();
	});
});

describe("migration run_end_codes", () => {
	const OLD_ENDS: [string, string | null, string | null, string][] = [
		["finished", null, null, "finished"],
		["finished", "Usage limit: 5 users", null, "finished"],
		["finished", "The server showed no activity", "done", "finished"],
		["finished", "The check failed.", "failed", "_OTHER"],
		[
			"stopped",
			"Usage limit: You've hit your limit. It resets after the stop time, so the run stopped. Resume the run to continue.",
			null,
			"agent.usage_limit",
		],
		[
			"stopped",
			"The network is down: offline. The next try is after the stop time, so the run stopped. Resume the run to continue.",
			null,
			"agent.network",
		],
		[
			"failed",
			'Node "w" failed: The network was down for more than 5 min: offline',
			null,
			"agent.network",
		],
		["stopped", "Reached the stop time", null, "stop_time"],
		[
			"failed",
			"The run spent $3.00 of its $1.00 budget, so it stopped. Resume it to spend up to $1.00 more.",
			null,
			"guard.budget",
		],
		[
			"failed",
			'Node "w" failed: The agent reached its limit of 4 turns, so the step stopped.',
			null,
			"guard.turns",
		],
		[
			"failed",
			'Node "w" failed: The agent called Read 3 times in a row with the same input, so the step stopped.',
			null,
			"guard.looping",
		],
		[
			"failed",
			'Node "w" failed: The agent showed no activity for 1 min, so the step stopped.',
			null,
			"guard.idle",
		],
		[
			"failed",
			'The run reached the limit of 10 steps before node "w". Resume it to continue.',
			null,
			"guard.max_steps",
		],
		["stopped", null, null, "stopped_by_person"],
		[
			"stopped",
			"Stopped after the running step, as asked.",
			null,
			"stopped_by_person",
		],
		["failed", null, "failed", "_OTHER"],
		["failed", "Something else.", null, "_OTHER"],
		["interrupted", "Night Shift stopped.", null, "_OTHER"],
	];

	const CURRENT: [string, string][] = [
		[
			"RunEnded",
			'{"status":"failed","reason":"Usage limit: soon","endReason":"_OTHER"}',
		],
		["RunEnded", '{"status":"finished","reason":null,"endReason":"finished"}'],
		[
			"WorktreeRemoved",
			'{"projectId":"p","runId":"r","worktreePath":null,"branches":["b"]}',
		],
		["OfferWithdrawn", '{"deviceId":"d","profile":"p","by":"person-1"}'],
		["RunEnded", "[1]"],
		["RunEnded", '"Reached the stop time"'],
		["WorktreeRemoved", '["by"]'],
		["RunEnded", "{not json"],
	];

	async function seed(db: Database): Promise<void> {
		let seq = 0;
		const add = (type: string, payload: string) =>
			db.run(
				sql`INSERT INTO event (space_id, run_id, type, payload, walker_id, walker_seq) VALUES ('s', 'r', ${type}, ${payload}, 'd', ${++seq})`,
			);
		for (const [i, [status, reason, result]] of OLD_ENDS.entries()) {
			await add(
				"RunEnded",
				JSON.stringify({
					status,
					reason,
					...(result ? { result } : {}),
					...(i % 2 ? { endReason: null } : {}),
				}),
			);
		}
		for (const by of ["cleanup", "person"]) {
			await add(
				"WorktreeRemoved",
				JSON.stringify({
					projectId: "p",
					runId: "r",
					worktreePath: "/work/r",
					branches: [],
					by,
				}),
			);
		}
		for (const [type, payload] of CURRENT) await add(type, payload);
	}

	const events = (db: Database) =>
		rows<{ seq: number; type: string; payload: string }>(
			db,
			"SELECT seq, type, payload FROM event ORDER BY seq",
		);

	async function folderOf(db: Database): Promise<string> {
		const [main] = await rows<{ file: string }>(db, "PRAGMA database_list");
		return join(main?.file as string, "..");
	}

	test("gives each old run end its code and takes who removed it out of each removal, after a copy of the database", async () => {
		const db = await databaseBefore("run_end_codes");
		await seed(db);
		const before = await events(db);
		const info = spyOn(console, "info").mockImplementation(() => {});

		await migrateDb(db);

		const after = await events(db);
		const ends = after.slice(0, OLD_ENDS.length);
		expect(ends.map((e) => JSON.parse(e.payload).endReason)).toEqual(
			OLD_ENDS.map(([, , , code]) => code),
		);
		for (const [i, end] of ends.entries()) {
			const { endReason: _, ...rest } = JSON.parse(end.payload);
			const { endReason: __, ...was } = JSON.parse(
				before[i]?.payload as string,
			);
			expect(rest).toEqual(was);
		}
		const removals = after.slice(OLD_ENDS.length, OLD_ENDS.length + 2);
		expect(removals.map((e) => JSON.parse(e.payload))).toEqual([
			{ projectId: "p", runId: "r", worktreePath: "/work/r", branches: [] },
			{ projectId: "p", runId: "r", worktreePath: "/work/r", branches: [] },
		]);
		expect(after.slice(OLD_ENDS.length + 2)).toEqual(
			before.slice(OLD_ENDS.length + 2),
		);

		const backups = join(await folderOf(db), "backups");
		const [name, ...more] = readdirSync(backups);
		expect(more).toEqual([]);
		expect(name).toStartWith("before-run-end-codes-");
		const copy = createDb(
			{ DATABASE_URL: `file:${join(backups, name as string)}` },
			{ singleFile: true },
		);
		expect(await events(copy)).toEqual(before);
		copy.$client.close();
		expect(info).toHaveBeenCalledWith(
			`Migration 20261127112537_run_end_codes: gave ${OLD_ENDS.length} run ends their code and took who removed them out of 2 removals of run files. The copy of the database: ${join(backups, name as string)}`,
		);

		info.mockClear();
		const again = readFileSync(
			join(migrationsFolder, "20261127112537_run_end_codes", "migration.sql"),
			"utf8",
		).split("--> statement-breakpoint");
		for (const statement of again) await db.run(sql.raw(statement));
		await migrateDb(db);
		expect(await events(db)).toEqual(after);
		expect(readdirSync(backups)).toEqual([name as string]);
		expect(info).not.toHaveBeenCalled();
		info.mockRestore();
	});

	test("a database with nothing to change gets no copy and no line", async () => {
		const db = await databaseBefore("run_end_codes");
		for (const [i, [type, payload]] of CURRENT.slice(0, 4).entries()) {
			await db.run(
				sql`INSERT INTO event (space_id, type, payload, walker_id, walker_seq) VALUES ('s', ${type}, ${payload}, 'd', ${i + 1})`,
			);
		}
		const before = await events(db);
		const info = spyOn(console, "info").mockImplementation(() => {});
		await migrateDb(db);
		expect(await events(db)).toEqual(before);
		expect(existsSync(join(await folderOf(db), "backups"))).toBe(false);
		expect(info).not.toHaveBeenCalled();
		info.mockRestore();
	});
});

describe("migration host_space_no_host", () => {
	const seed = [
		"INSERT INTO organization (id, name, slug, created_at) VALUES ('kept', 'Kept', 'host-kept', 1)",
		"INSERT INTO organization (id, name, slug, created_at) VALUES ('left-a', 'Left A', 'host-left-a', 1)",
		"INSERT INTO organization (id, name, slug, created_at) VALUES ('left-none', 'Left none', 'host-left-none', 1)",
		"INSERT INTO organization (id, name, slug, created_at) VALUES ('left-two', 'Left two', 'host-left-two', 1)",
		"INSERT INTO host_space (space_id, host_id, name, role, personal, updated_at) VALUES ('kept', 'host-a', 'Kept there', 'member', 0, 5)",
		"INSERT INTO host_space (space_id, host_id, name, role, personal, left_at, updated_at) VALUES ('left-a', 'host-a', 'Left A', '', 0, 7, 7)",
		"INSERT INTO host_space (space_id, host_id, name, role, personal, left_at, updated_at) VALUES ('left-none', '', 'Left none', '', 0, 7, 7)",
		"INSERT INTO host_space (space_id, host_id, name, role, personal, left_at, updated_at) VALUES ('left-two', '', 'Left two', '', 0, 7, 7)",
		"INSERT INTO host_space (space_id, host_id, name, role, personal, updated_at) VALUES ('open', '', 'Open', 'member', 0, 9)",
	];
	const hostSpaces = (db: Database) =>
		rows(db, "SELECT * FROM host_space ORDER BY space_id");
	const spaces = (db: Database) =>
		rows(db, "SELECT * FROM organization ORDER BY id");

	async function folderOf(db: Database): Promise<string> {
		const [main] = await rows<{ file: string }>(db, "PRAGMA database_list");
		return join(main?.file as string, "..");
	}

	test("removes each left row with no Host, after a copy of the database, and nothing else", async () => {
		const db = await databaseBefore("host_space_no_host");
		for (const statement of seed) await db.run(sql.raw(statement));
		const before = await hostSpaces(db);
		const spacesBefore = await spaces(db);
		const info = spyOn(console, "info").mockImplementation(() => {});

		await migrateDb(db);

		const after = await hostSpaces(db);
		expect(after).toEqual(
			before.filter(
				(row) => row.space_id !== "left-none" && row.space_id !== "left-two",
			),
		);
		expect(after.map((row) => row.space_id)).toEqual([
			"kept",
			"left-a",
			"open",
		]);
		expect(await spaces(db)).toEqual(spacesBefore);

		const backups = join(await folderOf(db), "backups");
		const [name, ...more] = readdirSync(backups);
		expect(more).toEqual([]);
		expect(name).toStartWith("before-host-space-no-host-");
		const copy = createDb(
			{ DATABASE_URL: `file:${join(backups, name as string)}` },
			{ singleFile: true },
		);
		expect(await hostSpaces(copy)).toEqual(before);
		copy.$client.close();
		expect(info).toHaveBeenCalledWith(
			`Migration 20261127203029_host_space_no_host: removed 2 host_space rows of Spaces this computer left that name no Host. These Spaces stay on this computer and do not come back from a Host. The copy of the database: ${join(backups, name as string)}`,
		);

		info.mockClear();
		const again = readFileSync(
			join(
				migrationsFolder,
				"20261127203029_host_space_no_host",
				"migration.sql",
			),
			"utf8",
		);
		await db.run(sql.raw(again));
		await migrateDb(db);
		expect(await hostSpaces(db)).toEqual(after);
		expect(readdirSync(backups)).toEqual([name as string]);
		expect(info).not.toHaveBeenCalled();
		info.mockRestore();
	});

	test("one copy serves both when run_end_codes needs one in the same pass", async () => {
		const db = await databaseBefore("run_end_codes");
		for (const statement of [
			...seed.slice(0, 4),
			seed[6] as string,
			seed[7] as string,
			`INSERT INTO event (space_id, run_id, type, payload, walker_id, walker_seq) VALUES ('s', 'r', 'RunEnded', '{"status":"finished","reason":null}', 'd', 1)`,
		]) {
			await db.run(sql.raw(statement));
		}
		const before = await hostSpaces(db);
		const info = spyOn(console, "info").mockImplementation(() => {});

		await migrateDb(db);

		expect(await hostSpaces(db)).toEqual([]);
		const backups = join(await folderOf(db), "backups");
		const [name, ...more] = readdirSync(backups);
		expect(more).toEqual([]);
		expect(name).toStartWith("before-run-end-codes-");
		const path = join(backups, name as string);
		const copy = createDb(
			{ DATABASE_URL: `file:${path}` },
			{ singleFile: true },
		);
		expect(await hostSpaces(copy)).toEqual(before);
		copy.$client.close();
		const lines = info.mock.calls.map(([line]) => String(line));
		expect(lines).toHaveLength(2);
		expect(lines[0]).toStartWith(
			"Migration 20261127112537_run_end_codes: gave 1 run ends",
		);
		expect(lines[1]).toStartWith(
			"Migration 20261127203029_host_space_no_host: removed 2 host_space rows",
		);
		for (const line of lines)
			expect(line).toEndWith(`The copy of the database: ${path}`);
		info.mockRestore();
	});

	test("a database that takes both migrations in one go keeps no such row, and gets no copy", async () => {
		const db = await databaseBefore("host_space_left");
		for (const statement of [
			"INSERT INTO organization (id, name, slug, created_at) VALUES ('left-none', 'Left none', 'host-left-none', 1)",
			"INSERT INTO organization (id, name, slug, created_at) VALUES ('left-a', 'Left A', 'host-left-a', 1)",
			"INSERT INTO sync_cursor (host_id, space_id, walker_id, walker_seq) VALUES ('host-a', 'left-a', 'w1', 3)",
		]) {
			await db.run(sql.raw(statement));
		}
		const spacesBefore = await spaces(db);
		const info = spyOn(console, "info").mockImplementation(() => {});
		await migrateDb(db);
		expect(
			await rows(
				db,
				"SELECT space_id, host_id FROM host_space ORDER BY space_id",
			),
		).toEqual([{ space_id: "left-a", host_id: "host-a" }]);
		expect(await spaces(db)).toEqual(spacesBefore);
		expect(existsSync(join(await folderOf(db), "backups"))).toBe(false);
		info.mockRestore();
	});

	test("a database with no such rows gets no copy and no line", async () => {
		const db = await databaseBefore("host_space_no_host");
		for (const statement of [...seed.slice(0, 6), seed[8] as string]) {
			await db.run(sql.raw(statement));
		}
		const before = await hostSpaces(db);
		const info = spyOn(console, "info").mockImplementation(() => {});
		await migrateDb(db);
		expect(await hostSpaces(db)).toEqual(before);
		expect(existsSync(join(await folderOf(db), "backups"))).toBe(false);
		expect(info).not.toHaveBeenCalled();
		info.mockRestore();
	});
});

describe("migration answer_cost_known", () => {
	const answers = (db: Database) =>
		rows<{ key: string; agent: string; entry: string | null }>(
			db,
			"SELECT key, agent, entry FROM answer_cost ORDER BY key",
		);

	async function folderOf(db: Database): Promise<string> {
		const [main] = await rows<{ file: string }>(db, "PRAGMA database_list");
		return join(main?.file as string, "..");
	}

	test("removes each answer of an agent or a place this version does not know, after a copy of the database", async () => {
		const db = await databaseBefore("answer_cost_known");
		for (const [key, agent, entry] of [
			["k1", "builder", "'flow.build'"],
			["k2", "learner", "NULL"],
			["k3", "decider", "'flow.build'"],
			["k4", "improver", "'somewhere.new'"],
		]) {
			await db.run(
				sql.raw(
					`INSERT INTO answer_cost (key, space_id, person_id, agent, entry, input_tokens, output_tokens, at) VALUES ('${key}', 's', 'p', '${agent}', ${entry}, 1, 1, 1)`,
				),
			);
		}
		const before = await answers(db);
		const info = spyOn(console, "info").mockImplementation(() => {});

		await migrateDb(db);

		expect(await answers(db)).toEqual([
			{ key: "k1", agent: "builder", entry: "flow.build" },
			{ key: "k2", agent: "learner", entry: null },
		]);
		const backups = join(await folderOf(db), "backups");
		const [name, ...more] = readdirSync(backups);
		expect(more).toEqual([]);
		expect(name).toStartWith("before-answer-cost-known-");
		const copy = createDb(
			{ DATABASE_URL: `file:${join(backups, name as string)}` },
			{ singleFile: true },
		);
		expect(await answers(copy)).toEqual(before);
		copy.$client.close();
		expect(info).toHaveBeenCalledWith(
			`Migration 20261201211620_answer_cost_known: removed 2 answer_cost rows of an agent or a place this version does not know. The copy of the database: ${join(backups, name as string)}`,
		);
		info.mockRestore();
	});

	test("a database with only known answers needs no copy", async () => {
		const db = await databaseBefore("answer_cost_known");
		await db.run(
			sql.raw(
				"INSERT INTO answer_cost (key, space_id, person_id, agent, entry, input_tokens, output_tokens, at) VALUES ('k1', 's', 'p', 'explainer', 'run.why', 1, 1, 1)",
			),
		);
		const info = spyOn(console, "info").mockImplementation(() => {});

		await migrateDb(db);

		expect(await answers(db)).toHaveLength(1);
		expect(existsSync(join(await folderOf(db), "backups"))).toBe(false);
		expect(info).not.toHaveBeenCalled();
		info.mockRestore();
	});
});

describe("migration run_current_shape", () => {
	type Run = {
		id: string;
		deviceId?: string | null;
		deviceNames?: string | null;
		worktreePath?: string;
		events?: [string, Record<string, unknown>][];
	};

	const current = (id: string): Run => ({
		id,
		events: [
			["RunStarted", { inputs: {} }],
			[
				"WorktreeCreated",
				{ worktreePath: `/w/${id}`, branch: "b", baseRef: "main" },
			],
			[
				"StepStarted",
				{
					nodeType: "agent",
					deviceId: "d1",
					rung: { by: "agent", last: true },
				},
			],
			["StepStarted", { nodeType: "value", deviceId: "d1" }],
			["StepStarted", { nodeType: "agent", deviceId: "d1", test: "pinned" }],
			["ItemStarted", { inputs: { item: 1 } }],
			["StopRequested", { by: "person" }],
			["RunResumed", { by: "person" }],
		],
	});

	let seq = 0;
	async function addRun(db: Database, run: Run): Promise<void> {
		const deviceId = run.deviceId === undefined ? "d1" : run.deviceId;
		const names =
			run.deviceNames === undefined ? '{"d1":"Mac"}' : run.deviceNames;
		await db.run(
			sql`INSERT INTO run (id, space_id, project_id, flow, title, worktree_path, branch, base_ref, walker_id, device_id, device_names, started_by) VALUES (${run.id}, 's', 'p1', '{}', 'Run', ${run.worktreePath ?? `/w/${run.id}`}, 'b', 'main', 'd1', ${deviceId}, ${names}, 'person-1')`,
		);
		await db.run(
			sql`INSERT INTO step (id, space_id, run_id, node_id, node_type, visit, transcript_path, device_id) VALUES (${`${run.id}-s`}, 's', ${run.id}, 'build', 'agent', 1, '/t', 'd1')`,
		);
		await db.run(
			sql`INSERT INTO agent_session (id, space_id, run_id, step_id, prompt) VALUES (${`${run.id}-a`}, 's', ${run.id}, ${`${run.id}-s`}, 'Go')`,
		);
		await db.run(
			sql`INSERT INTO lg_checkpoint (thread_id, checkpoint_id) VALUES (${run.id}, 'c1')`,
		);
		await db.run(
			sql`INSERT INTO lg_write (thread_id, checkpoint_id, task_id, idx, channel) VALUES (${run.id}, 'c1', 't', 0, 'x')`,
		);
		await db.run(
			sql`INSERT INTO run_command (id, space_id, run_id, walker_id, kind, payload, person_id) VALUES (${`${run.id}-c`}, 's', ${run.id}, 'd1', 'run.stop', '{}', 'person-1')`,
		);
		await db.run(
			sql`INSERT INTO notification_delivery (person_id, key, kind, space_id, run_id, status) VALUES ('person-1', ${`${run.id}-n`}, 'gate', 's', ${run.id}, 'sent')`,
		);
		await db.run(
			sql`INSERT INTO run_lease (space_id, name, run_id, run_title, walker_id, taken_at, expires_at, ttl_ms) VALUES ('s', ${`${run.id}-l`}, ${run.id}, 'Run', 'd1', 1, 2, 1)`,
		);
		for (const [type, payload] of run.events ?? []) {
			await db.run(
				sql`INSERT INTO event (space_id, run_id, type, payload, walker_id, walker_seq) VALUES ('s', ${run.id}, ${type}, ${JSON.stringify(payload)}, 'd1', ${++seq})`,
			);
		}
	}

	const without = (id: string, type: string, field: string): Run => {
		const run = current(id);
		return {
			...run,
			events: (run.events ?? []).map(([each, payload]) => {
				if (each !== type) return [each, payload];
				const { [field]: _, ...rest } = payload;
				return [each, rest];
			}),
		};
	};

	const left = async (db: Database, table: string, column = "run_id") =>
		(
			await rows<{ id: string }>(
				db,
				`SELECT DISTINCT ${column} AS id FROM ${table} ORDER BY ${column}`,
			)
		).map((row) => row.id);

	async function folderOf(db: Database): Promise<string> {
		const [main] = await rows<{ file: string }>(db, "PRAGMA database_list");
		return join(main?.file as string, "..");
	}

	async function databaseWith(...runs: Run[]): Promise<Database> {
		const db = await databaseBefore("run_current_shape");
		await db.run(
			sql.raw(
				"INSERT INTO project (id, space_id, name) VALUES ('p1', 's', 'repo')",
			),
		);
		for (const run of runs) await addRun(db, run);
		return db;
	}

	test("removes each run of an older shape with all of its rows, after a copy of the database", async () => {
		const db = await databaseWith(
			current("r-now"),
			{
				id: "r-waits",
				worktreePath: "",
				events: [["RunStarted", { inputs: {} }]],
			},
			{ ...current("r-device"), deviceId: null },
			{ ...current("r-names"), deviceNames: null },
			{ ...current("r-other-names"), deviceNames: '{"d2":"Pi"}' },
			{ id: "r-tree", events: [["RunStarted", { inputs: {} }]] },
			without("r-rung", "StepStarted", "rung"),
			without("r-stop", "StopRequested", "by"),
			without("r-resume", "RunResumed", "by"),
			{
				...without("r-params", "RunStarted", "inputs"),
				events: [
					["RunStarted", { params: { topic: "x" } }],
					...(current("r-params").events ?? []).slice(1),
				],
			},
			without("r-item", "ItemStarted", "inputs"),
		);
		const before = await left(db, "run", "id");
		const info = spyOn(console, "info").mockImplementation(() => {});

		await migrateDb(db);

		const kept = ["r-now", "r-waits"];
		expect(await left(db, "run", "id")).toEqual(kept);
		expect(await left(db, "step")).toEqual(kept);
		expect(await left(db, "agent_session")).toEqual(kept);
		expect(await left(db, "event")).toEqual(kept);
		expect(await left(db, "run_command")).toEqual(kept);
		expect(await left(db, "notification_delivery")).toEqual(kept);
		expect(await left(db, "run_lease")).toEqual(kept);
		expect(await left(db, "lg_checkpoint", "thread_id")).toEqual(kept);
		expect(await left(db, "lg_write", "thread_id")).toEqual(kept);
		const backups = join(await folderOf(db), "backups");
		const [name, ...more] = readdirSync(backups);
		expect(more).toEqual([]);
		expect(name).toStartWith("before-run-current-shape-");
		const copy = createDb(
			{ DATABASE_URL: `file:${join(backups, name as string)}` },
			{ singleFile: true },
		);
		expect(await left(copy, "run", "id")).toEqual(before);
		copy.$client.close();
		expect(info).toHaveBeenCalledWith(
			`Migration 20261201230029_run_current_shape: removed 9 runs of an older shape, with their steps, sessions, events, commands, notifications, leases and checkpoints. The copy of the database: ${join(backups, name as string)}`,
		);
		info.mockRestore();
	});

	test("reads the migrations of the folder it is given, also to count the older runs", async () => {
		const db = await databaseWith(
			current("r-now"),
			without("r-stop", "StopRequested", "by"),
		);
		const given = migrationsThrough("notification_settings_current");
		const shape = join(
			given,
			"20261201230029_run_current_shape",
			"migration.sql",
		);
		const [, ...rest] = readFileSync(shape, "utf8").split(
			"--> statement-breakpoint",
		);
		writeFileSync(
			shape,
			[
				"CREATE TEMP TABLE `older_run` AS\nSELECT `id` FROM `run` WHERE 0;\n",
				...rest,
			].join("--> statement-breakpoint"),
		);
		const info = spyOn(console, "info").mockImplementation(() => {});

		await migrateDb(db, { migrationsFolder: given });

		expect(await left(db, "run", "id")).toEqual(["r-now", "r-stop"]);
		expect(existsSync(join(await folderOf(db), "backups"))).toBe(false);
		info.mockRestore();
	});

	test("a database with only runs of the current shape needs no copy", async () => {
		const db = await databaseWith(current("r-now"), {
			id: "r-waits",
			worktreePath: "",
			events: [["RunStarted", { inputs: {} }]],
		});
		const info = spyOn(console, "info").mockImplementation(() => {});

		await migrateDb(db, {
			migrationsFolder: migrationsThrough("run_current_shape"),
		});

		expect(await left(db, "run", "id")).toEqual(["r-now", "r-waits"]);
		expect(await left(db, "event")).toEqual(["r-now", "r-waits"]);
		expect(existsSync(join(await folderOf(db), "backups"))).toBe(false);
		expect(info).not.toHaveBeenCalled();
		info.mockRestore();
	});
});

describe("migration park_end_reason", () => {
	const park = (endReason?: string) => ({
		kind: "parked",
		stepId: "s1",
		nodeId: "build",
		visit: 1,
		harnessSessionId: null,
		status: "stopped",
		reason: null,
		...(endReason ? { endReason } : {}),
	});

	const checkpointOf = (pending: Record<string, unknown>) =>
		JSON.stringify({
			v: 4,
			id: "c1",
			channel_values: { nodes: {}, pending },
		});

	async function addThread(
		db: Database,
		id: string,
		checkpoint: string,
		writes: [string, unknown][] = [],
	): Promise<void> {
		await db.run(
			sql`INSERT INTO run (id, space_id, project_id, flow, title, worktree_path, branch, base_ref, walker_id, device_id, device_names, started_by) VALUES (${id}, 's', 'p1', '{}', 'Run', '', 'b', 'main', 'd1', 'd1', '{"d1":"Mac"}', 'person-1')`,
		);
		await db.run(
			sql`INSERT INTO lg_checkpoint (thread_id, checkpoint_id, type, checkpoint, metadata) VALUES (${id}, 'c1', 'json', ${Buffer.from(checkpoint)}, ${Buffer.from("{}")})`,
		);
		let idx = 0;
		for (const [channel, value] of writes) {
			await db.run(
				sql`INSERT INTO lg_write (thread_id, checkpoint_id, task_id, idx, channel, type, value) VALUES (${id}, 'c1', 't', ${idx++}, ${channel}, 'json', ${Buffer.from(JSON.stringify(value))})`,
			);
		}
	}

	async function databaseWithParks(): Promise<Database> {
		const db = await databaseBefore("park_end_reason");
		await db.run(
			sql.raw(
				"INSERT INTO project (id, space_id, name) VALUES ('p1', 's', 'repo')",
			),
		);
		await addThread(
			db,
			"r-now",
			checkpointOf({ build: park("stopped_by_person") }),
			[
				["__interrupt__", [{ id: "i", value: park("stopped_by_person") }]],
				["pending", { build: park("_OTHER"), other: null }],
			],
		);
		await addThread(db, "r-empty", checkpointOf({}), [["pending", null]]);
		return db;
	}

	const threads = async (db: Database, table: string) =>
		(
			await rows<{ id: string }>(
				db,
				`SELECT DISTINCT thread_id AS id FROM ${table} ORDER BY thread_id`,
			)
		).map((row) => row.id);

	async function folderOf(db: Database): Promise<string> {
		const [main] = await rows<{ file: string }>(db, "PRAGMA database_list");
		return join(main?.file as string, "..");
	}

	test("removes the checkpoints of each run whose park has no end reason, after a copy of the database, and keeps the run", async () => {
		const db = await databaseWithParks();
		await addThread(db, "r-held", checkpointOf({ build: park() }));
		await addThread(db, "r-interrupt", checkpointOf({}), [
			["__interrupt__", [{ id: "i", value: park() }]],
		]);
		await addThread(db, "r-write", checkpointOf({}), [["pending", park()]]);
		await addThread(db, "r-writes", checkpointOf({}), [
			["pending", { build: park(), other: null }],
		]);
		const info = spyOn(console, "info").mockImplementation(() => {});

		await migrateDb(db);

		const kept = ["r-empty", "r-now"];
		expect(await threads(db, "lg_checkpoint")).toEqual(kept);
		expect(await threads(db, "lg_write")).toEqual(kept);
		expect(
			(await rows<{ id: string }>(db, "SELECT id FROM run ORDER BY id")).map(
				(row) => row.id,
			),
		).toEqual([
			"r-empty",
			"r-held",
			"r-interrupt",
			"r-now",
			"r-write",
			"r-writes",
		]);
		const backups = join(await folderOf(db), "backups");
		const [name, ...more] = readdirSync(backups);
		expect(more).toEqual([]);
		expect(name).toStartWith("before-park-end-reason-");
		const copy = createDb(
			{ DATABASE_URL: `file:${join(backups, name as string)}` },
			{ singleFile: true },
		);
		expect(await threads(copy, "lg_checkpoint")).toEqual([
			"r-empty",
			"r-held",
			"r-interrupt",
			"r-now",
			"r-write",
			"r-writes",
		]);
		copy.$client.close();
		expect(info).toHaveBeenCalledWith(
			`Migration 20261202070000_park_end_reason: removed the checkpoints of 4 runs that hold a park without an end reason. These runs resume from their log. The copy of the database: ${join(backups, name as string)}`,
		);
		info.mockRestore();
	});

	test("a database whose parks all name their end reason needs no copy", async () => {
		const db = await databaseWithParks();
		const info = spyOn(console, "info").mockImplementation(() => {});

		await migrateDb(db, {
			migrationsFolder: migrationsThrough("park_end_reason"),
		});

		expect(await threads(db, "lg_checkpoint")).toEqual(["r-empty", "r-now"]);
		expect(await threads(db, "lg_write")).toEqual(["r-empty", "r-now"]);
		expect(existsSync(join(await folderOf(db), "backups"))).toBe(false);
		expect(info).not.toHaveBeenCalled();
		info.mockRestore();
	});
});

async function folderOfDb(db: Database): Promise<string> {
	const [main] = await rows<{ file: string }>(db, "PRAGMA database_list");
	return join(main?.file as string, "..");
}

async function onlyCopy(db: Database, before: string): Promise<string> {
	const backups = join(await folderOfDb(db), "backups");
	const [name, ...more] = readdirSync(backups);
	expect(more).toEqual([]);
	expect(name).toStartWith(`before-${before}-`);
	return join(backups, name as string);
}

const copyOf = (path: string) =>
	createDb({ DATABASE_URL: `file:${path}` }, { singleFile: true });

const tablesOf = async (db: Database) =>
	(
		await rows<{ name: string }>(
			db,
			"SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
		)
	).map((row) => row.name);

const columnsOf = async (db: Database, table: string) =>
	(
		await rows<{ name: string }>(
			db,
			`SELECT name FROM pragma_table_info('${table}')`,
		)
	).map((row) => row.name);

describe("migration device_config_gone", () => {
	const replaced = [
		"setting",
		"connection",
		"cli_tool",
		"agent_profile",
		"secret",
	];

	test("removes the five tables the Device document replaced, after a copy of the database", async () => {
		const db = await databaseBefore("device_config_gone");
		for (const statement of [
			"INSERT INTO setting (key, value) VALUES ('maxConcurrentRuns', '4')",
			"INSERT INTO setting (key, value) VALUES ('claudeBin', '\"/opt/claude\"')",
			"INSERT INTO connection (name, server) VALUES ('tracker', '{}')",
			"INSERT INTO cli_tool (name) VALUES ('gh')",
			"INSERT INTO agent_profile (name, settings) VALUES ('builder', '{}')",
			"INSERT INTO secret (name) VALUES ('TRACKER_TOKEN')",
		]) {
			await db.run(sql.raw(statement));
		}
		const info = spyOn(console, "info").mockImplementation(() => {});

		await migrateDb(db);

		const tables = await tablesOf(db);
		for (const table of replaced) expect(tables).not.toContain(table);
		expect(tables).toContain("ydoc");
		const path = await onlyCopy(db, "device-config-gone");
		const copy = copyOf(path);
		expect(await rows(copy, "SELECT count(*) AS n FROM setting")).toEqual([
			{ n: 2 },
		]);
		copy.$client.close();
		expect(info).toHaveBeenCalledWith(
			`Migration 20261202080000_device_config_gone: removed 6 rows of the tables setting, connection, cli_tool, agent_profile, secret. The Device document holds this configuration. The copy of the database: ${path}`,
		);
		info.mockRestore();
	});

	test("empty tables go without a copy", async () => {
		const db = await databaseBefore("device_config_gone");
		const info = spyOn(console, "info").mockImplementation(() => {});

		await migrateDb(db);

		const tables = await tablesOf(db);
		for (const table of replaced) expect(tables).not.toContain(table);
		expect(existsSync(join(await folderOfDb(db), "backups"))).toBe(false);
		expect(info).not.toHaveBeenCalled();
		info.mockRestore();
	});
});

describe("migration run_plan_required", () => {
	let seq = 0;
	async function addRun(
		db: Database,
		id: string,
		{
			stepDevice = "d1" as string | null,
			started = { nodeType: "agent", deviceId: "d1" } as Record<
				string,
				unknown
			>,
			placements = null as string | null,
		} = {},
	): Promise<void> {
		await db.run(
			sql`INSERT INTO run (id, space_id, project_id, flow, title, worktree_path, branch, base_ref, walker_id, device_id, device_names, placements, started_by) VALUES (${id}, 's', 'p1', '{}', 'Run', '', 'b', 'main', 'd1', 'd1', '{"d1":"Mac"}', ${placements}, NULL)`,
		);
		await db.run(
			sql`INSERT INTO step (id, space_id, run_id, node_id, node_type, visit, transcript_path, device_id) VALUES (${`${id}-s`}, 's', ${id}, 'build', 'agent', 1, '/t', ${stepDevice})`,
		);
		await db.run(
			sql`INSERT INTO agent_session (id, space_id, run_id, step_id, prompt) VALUES (${`${id}-a`}, 's', ${id}, ${`${id}-s`}, 'Go')`,
		);
		await db.run(
			sql`INSERT INTO event (space_id, run_id, step_id, type, payload, walker_id, walker_seq) VALUES ('s', ${id}, ${`${id}-s`}, 'StepStarted', ${JSON.stringify(started)}, 'd1', ${++seq})`,
		);
	}

	async function databaseWithRuns(): Promise<Database> {
		const db = await databaseBefore("run_plan_required");
		await db.run(
			sql.raw(
				"INSERT INTO project (id, space_id, name) VALUES ('p1', 's', 'repo')",
			),
		);
		await addRun(db, "r-now");
		await addRun(db, "r-stand-in", {
			started: { nodeType: "agent", deviceId: "d1", test: "pinned" },
		});
		return db;
	}

	const runIds = async (db: Database, table = "run", column = "id") =>
		(
			await rows<{ id: string }>(
				db,
				`SELECT DISTINCT ${column} AS id FROM ${table} ORDER BY ${column}`,
			)
		).map((row) => row.id);

	test("removes each run with a step that names no Device and the placements, after a copy, and then requires the Device", async () => {
		const db = await databaseWithRuns();
		await addRun(db, "r-step-row", { stepDevice: null });
		await addRun(db, "r-stand-in-before", {
			started: { nodeType: "agent", test: "pinned" },
		});
		await addRun(db, "r-placed", { placements: '{"build":"d1"}' });
		const info = spyOn(console, "info").mockImplementation(() => {});

		await migrateDb(db);

		const kept = ["r-now", "r-placed", "r-stand-in"];
		expect(await runIds(db)).toEqual(kept);
		expect(await runIds(db, "step", "run_id")).toEqual(kept);
		expect(await runIds(db, "agent_session", "run_id")).toEqual(kept);
		expect(await runIds(db, "event", "run_id")).toEqual(kept);
		expect(await columnsOf(db, "run")).not.toContain("placements");
		expect(await rows(db, "PRAGMA foreign_key_check")).toEqual([]);
		const insert = async (statement: string) => {
			await db.run(sql.raw(statement));
		};
		await expect(
			insert(
				"INSERT INTO run (id, space_id, project_id, flow, title, worktree_path, branch, base_ref, walker_id) VALUES ('r-new', 's', 'p1', '{}', 'Run', '', 'b', 'main', 'd1')",
			),
		).rejects.toThrow();
		await expect(
			insert(
				"INSERT INTO step (id, space_id, run_id, node_id, node_type, visit, transcript_path) VALUES ('s-new', 's', 'r-now', 'build', 'agent', 2, '/t')",
			),
		).rejects.toThrow();
		const path = await onlyCopy(db, "run-plan-required");
		const copy = copyOf(path);
		expect(await runIds(copy)).toEqual([
			"r-now",
			"r-placed",
			"r-stand-in",
			"r-stand-in-before",
			"r-step-row",
		]);
		copy.$client.close();
		expect(info).toHaveBeenCalledWith(
			`Migration 20261202080100_run_plan_required: removed 2 runs with a step that names no Device, with all of their rows, and the placements of 1 runs. The copy of the database: ${path}`,
		);
		info.mockRestore();
	});

	test("runs whose steps all name their Device need no copy", async () => {
		const db = await databaseWithRuns();
		const info = spyOn(console, "info").mockImplementation(() => {});

		await migrateDb(db, {
			migrationsFolder: migrationsThrough("run_plan_required"),
		});

		expect(await runIds(db)).toEqual(["r-now", "r-stand-in"]);
		expect(info.mock.calls).toEqual([]);
		expect(existsSync(join(await folderOfDb(db), "backups"))).toBe(false);
		info.mockRestore();
	});
});

describe("migration merge_late_gone", () => {
	const addMerge = (db: Database, from: string, late: string | null) =>
		db.run(
			sql`INSERT INTO space_merge (from_space, host_id, person_id, state, backup, late) VALUES (${from}, 'h1', 'person-1', 'pushed', '/b', ${late})`,
		);

	test("removes what done merges kept of Projects they moved later, after a copy of the database", async () => {
		const db = await databaseBefore("merge_late_gone");
		await addMerge(db, "s-now", null);
		await addMerge(
			db,
			"s-late",
			JSON.stringify({ projectMap: {}, personMap: {} }),
		);
		const info = spyOn(console, "info").mockImplementation(() => {});

		await migrateDb(db);

		expect(await columnsOf(db, "space_merge")).not.toContain("late");
		expect(
			await rows(db, "SELECT from_space FROM space_merge ORDER BY from_space"),
		).toEqual([{ from_space: "s-late" }, { from_space: "s-now" }]);
		const path = await onlyCopy(db, "merge-late-gone");
		expect(info).toHaveBeenCalledWith(
			`Migration 20261202080200_merge_late_gone: removed what 1 merges kept of the Projects they moved after they were done. The copy of the database: ${path}`,
		);
		info.mockRestore();
	});

	test("merges that kept nothing late need no copy", async () => {
		const db = await databaseBefore("merge_late_gone");
		await addMerge(db, "s-now", null);
		const info = spyOn(console, "info").mockImplementation(() => {});

		await migrateDb(db);

		expect(await columnsOf(db, "space_merge")).not.toContain("late");
		expect(existsSync(join(await folderOfDb(db), "backups"))).toBe(false);
		expect(info).not.toHaveBeenCalled();
		info.mockRestore();
	});
});

describe("migration notification_settings_current", () => {
	const SCREENS = '{"web":true,"expo":false,"desktop":true}';

	async function addSettings(
		db: Database,
		person: string,
		{
			screens = SCREENS,
			urgencies = '["now","later"]',
			quiet = ["22:00", "07:00"] as [string | null, string | null],
		} = {},
	): Promise<void> {
		await db.run(
			sql`INSERT INTO notification_settings (person_id, screens, push_urgencies, quiet_start, quiet_end) VALUES (${person}, ${screens}, ${urgencies}, ${quiet[0]}, ${quiet[1]})`,
		);
	}

	const people = async (db: Database) =>
		(
			await rows<{ id: string }>(
				db,
				"SELECT person_id AS id FROM notification_settings ORDER BY person_id",
			)
		).map((row) => row.id);

	test("removes the settings the code cannot read, after a copy of the database", async () => {
		const db = await databaseBefore("notification_settings_current");
		await addSettings(db, "p-now");
		await addSettings(db, "p-quiet", { quiet: [null, null] });
		await addSettings(db, "p-empty-screens", { screens: "{}" });
		await addSettings(db, "p-some-screens", { screens: '{"expo":false}' });
		await addSettings(db, "p-bad-screens", { screens: "not json" });
		await addSettings(db, "p-soon", { urgencies: '["soon"]' });
		await addSettings(db, "p-no-list", { urgencies: "null" });
		await addSettings(db, "p-half-quiet", { quiet: ["22:00", null] });
		const info = spyOn(console, "info").mockImplementation(() => {});

		await migrateDb(db);

		expect(await people(db)).toEqual(["p-now", "p-quiet"]);
		const path = await onlyCopy(db, "notification-settings-current");
		const copy = copyOf(path);
		expect(await people(copy)).toHaveLength(8);
		copy.$client.close();
		expect(info).toHaveBeenCalledWith(
			`Migration 20261202080300_notification_settings_current: removed the notification settings of 6 persons, which had an older shape. They get the defaults. The copy of the database: ${path}`,
		);
		info.mockRestore();
	});

	test("settings of the current shape need no copy", async () => {
		const db = await databaseBefore("notification_settings_current");
		await addSettings(db, "p-now");
		await addSettings(db, "p-none", { urgencies: "[]" });
		const info = spyOn(console, "info").mockImplementation(() => {});

		await migrateDb(db);

		expect(await people(db)).toEqual(["p-none", "p-now"]);
		expect(existsSync(join(await folderOfDb(db), "backups"))).toBe(false);
		expect(info).not.toHaveBeenCalled();
		info.mockRestore();
	});
});

describe("migration flow_copy", () => {
	const FLOW =
		'{"version":10,"nodes":[{"id":"n","prompt":"Write the report ✓"}]}';
	const CALLED = '{"body":{"version":10,"nodes":[]}}';
	let seq = 0;

	async function addRun(
		db: Database,
		id: string,
		flow: string,
		bodyFlows: string,
		{ logged = true } = {},
	): Promise<void> {
		await db.run(
			sql`INSERT INTO run (id, space_id, project_id, flow, body_flows, title, worktree_path, branch, base_ref, walker_id, device_id, device_names) VALUES (${id}, 's', 'p1', ${flow}, ${bodyFlows}, 'Run', '', 'b', 'main', 'd1', 'd1', '{"d1":"Mac"}')`,
		);
		await db.run(
			sql`INSERT INTO run_facts (run_id, version, status, test, facts) VALUES (${id}, 1, 'finished', 0, '{}')`,
		);
		await db.run(
			sql`INSERT INTO step (id, space_id, run_id, node_id, node_type, visit, transcript_path, device_id) VALUES (${`${id}-s`}, 's', ${id}, 'n', 'agent', 1, '/t', 'd1')`,
		);
		await db.run(
			sql`INSERT INTO agent_session (id, space_id, run_id, step_id, prompt) VALUES (${`${id}-a`}, 's', ${id}, ${`${id}-s`}, ${`Go ${id}`})`,
		);
		if (logged) {
			await db.run(
				sql`INSERT INTO event (space_id, run_id, step_id, session_id, type, payload, walker_id, walker_seq) VALUES ('s', ${id}, ${`${id}-s`}, ${`${id}-a`}, 'SessionStarted', ${JSON.stringify({ prompt: `Go ${id}` })}, 'd1', ${++seq})`,
			);
		}
	}

	async function databaseWithRuns(): Promise<Database> {
		const db = await databaseBefore("flow_copy");
		await db.run(
			sql.raw(
				"INSERT INTO project (id, space_id, name) VALUES ('p1', 's', 'repo')",
			),
		);
		await addRun(db, "r1", FLOW, CALLED);
		await addRun(db, "r2", FLOW, "{}");
		await addRun(db, "r3", "{}", "{}");
		return db;
	}

	const flowsOf = (db: Database) =>
		rows<{ id: string; flow: string; body_flows: string }>(
			db,
			"SELECT run.id, f.json AS flow, b.json AS body_flows FROM run JOIN flow_copy f ON f.hash = run.flow_hash JOIN flow_copy b ON b.hash = run.body_flows_hash ORDER BY run.id",
		);

	test("a database without runs or sessions needs no copy and no line", async () => {
		const db = await databaseBefore("flow_copy");
		const info = spyOn(console, "info").mockImplementation(() => {});

		await migrateDb(db);

		expect(existsSync(join(await folderOfDb(db), "backups"))).toBe(false);
		expect(info).not.toHaveBeenCalled();
		info.mockRestore();
	});

	test("each distinct flow is stored once and every run reads the flows it had, after a copy of the database", async () => {
		const db = await databaseWithRuns();
		const info = spyOn(console, "info").mockImplementation(() => {});

		await migrateDb(db);

		expect(await flowsOf(db)).toEqual([
			{ id: "r1", flow: FLOW, body_flows: CALLED },
			{ id: "r2", flow: FLOW, body_flows: "{}" },
			{ id: "r3", flow: "{}", body_flows: "{}" },
		]);
		expect(
			await rows<{ n: number }>(db, "SELECT count(*) AS n FROM flow_copy"),
		).toEqual([{ n: 3 }]);
		expect(
			await rows<{ n: number }>(db, "SELECT count(*) AS n FROM run_facts"),
		).toEqual([{ n: 3 }]);
		expect(
			(
				await rows<{ name: string }>(db, "PRAGMA table_info(agent_session)")
			).map((column) => column.name),
		).not.toContain("prompt");
		const copy = await onlyCopy(db, "flow-copy");
		expect(info.mock.calls).toEqual([
			[
				`Migration 20261205233336_flow_copy: moved the flow copies of 3 runs into 3 stored copies, and 3 runs point to them. Removed the prompt column of 3 agent sessions. The SessionStarted event of 3 of them holds the same prompt. The copy of the database: ${copy}`,
			],
		]);
		info.mockRestore();
	});

	test("a prompt that no event holds is counted, and goes after a copy of the database", async () => {
		const db = await databaseWithRuns();
		await addRun(db, "r4", FLOW, "{}", { logged: false });
		const info = spyOn(console, "info").mockImplementation(() => {});

		await migrateDb(db);

		const backups = readdirSync(join(await folderOfDb(db), "backups"));
		expect(backups).toHaveLength(1);
		expect(backups[0]).toStartWith("before-flow-copy-");
		expect(String(info.mock.calls[0]?.[0])).toContain(
			"Removed the prompt column of 4 agent sessions. The SessionStarted event of 3 of them holds the same prompt. The copy of the database:",
		);
		info.mockRestore();
	});
});

describe("migration session_spend_live", () => {
	let seq = 0;
	const spent = (inputTokens: number, costUsd: number | null) => ({
		usage: { inputTokens, outputTokens: 1 },
		costUsd,
		...(costUsd === null ? {} : { costSource: "estimated" }),
	});

	async function logged(
		db: Database,
		sessionId: string,
		type: string,
		payload: object,
		walkerId = "d1",
	): Promise<void> {
		await db.run(
			sql`INSERT INTO event (space_id, run_id, step_id, session_id, type, payload, walker_id, walker_seq) VALUES ('s', 'r1', 's1', ${sessionId}, ${type}, ${JSON.stringify(payload)}, ${walkerId}, ${++seq})`,
		);
	}

	const ended = (usage: object | null, costUsd: number | null) => ({
		outcome: "interrupted",
		error: null,
		errorKind: null,
		usage,
		costUsd,
		resetAt: null,
	});

	const endsOf = async (db: Database) =>
		(
			await rows<{ session_id: string; payload: string }>(
				db,
				"SELECT session_id, payload FROM event WHERE type = 'SessionEnded' ORDER BY session_id",
			)
		).map((row) => [row.session_id, JSON.parse(row.payload)]);

	test("each session keeps its last spend in its end, and the spend events go after a copy of the database", async () => {
		const db = await databaseBefore("session_spend_live");
		await logged(db, "a", "SessionUsage", spent(10, 0.1));
		await logged(db, "a", "SessionUsage", spent(20, 0.2));
		await logged(db, "a", "SessionEnded", ended(null, null));
		await logged(db, "b", "SessionUsage", spent(30, 0.3));
		await logged(db, "b", "SessionEnded", ended({ inputTokens: 40 }, 0.4));
		await logged(db, "c", "SessionUsage", spent(50, null));
		await logged(db, "c", "SessionEnded", ended(null, null));
		await logged(db, "open", "SessionUsage", spent(60, 0.6), "d2");
		const info = spyOn(console, "info").mockImplementation(() => {});

		await migrateDb(db);

		expect(await endsOf(db)).toEqual([
			["a", { ...ended(spent(20, 0.2).usage, 0.2), costSource: "estimated" }],
			["b", ended({ inputTokens: 40 }, 0.4)],
			["c", ended(spent(50, null).usage, null)],
		]);
		expect(
			await rows<{ n: number }>(
				db,
				"SELECT count(*) AS n FROM event WHERE type = 'SessionUsage'",
			),
		).toEqual([{ n: 0 }]);
		const copy = await onlyCopy(db, "session-spend-live");
		expect(info.mock.calls).toEqual([
			[
				`Migration 20261208192337_session_spend_live: removed 5 SessionUsage events of 4 agent sessions. A session keeps its spend in its SessionEnded event. 2 of these events took the last spend so far, because they had no spend or no cost of their own. The copy of the database: ${copy}`,
			],
		]);
		info.mockRestore();
	});

	test("a Walker numbers its next event after the spend events that went", async () => {
		const db = await databaseBefore("session_spend_live");
		await logged(db, "a", "SessionStarted", {});
		await logged(db, "a", "SessionUsage", spent(10, 0.1));
		await logged(db, "a", "SessionUsage", spent(20, 0.2));
		const info = spyOn(console, "info").mockImplementation(() => {});

		await migrateDb(db);

		expect(
			await rows<{ walker_id: string; walker_seq: number }>(
				db,
				"SELECT walker_id, walker_seq FROM walker_top",
			),
		).toEqual([{ walker_id: "d1", walker_seq: seq }]);
		info.mockRestore();
	});

	test("a database without spend events needs no copy and no line", async () => {
		const db = await databaseBefore("session_spend_live");
		const info = spyOn(console, "info").mockImplementation(() => {});

		await migrateDb(db);

		expect(existsSync(join(await folderOfDb(db), "backups"))).toBe(false);
		expect(info).not.toHaveBeenCalled();
		info.mockRestore();
	});
});

describe("migration session_cost_corrected", () => {
	const mark = (db: Database) =>
		rows<{ id: number; through: number; corrected_at: number | null }>(
			db,
			"SELECT id, through, corrected_at FROM session_cost_corrected",
		);

	test("names the last event that the older version stored, and leaves the correction to the start", async () => {
		const db = await databaseBefore("session_cost_corrected");
		for (const walkerSeq of [1, 2, 3]) {
			await db.run(
				sql`INSERT INTO event (space_id, run_id, type, payload, walker_id, walker_seq) VALUES ('s', 'r1', 'EdgeTaken', '{}', 'd1', ${walkerSeq})`,
			);
		}
		const [last] = await rows<{ seq: number }>(
			db,
			"SELECT max(seq) AS seq FROM event",
		);

		await migrateDb(db);

		expect(await mark(db)).toEqual([
			{ id: 1, through: last?.seq ?? -1, corrected_at: null },
		]);
	});

	test("a new database has no event to correct", async () => {
		const db = await databaseBefore("session_cost_corrected");

		await migrateDb(db);

		expect(await mark(db)).toEqual([{ id: 1, through: 0, corrected_at: null }]);
	});
});
