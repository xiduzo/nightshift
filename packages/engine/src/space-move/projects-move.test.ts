import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { fakeHarness } from "@nightshift/agents/testing";
import {
	agentSession,
	clone,
	event,
	keptVariable,
	organization,
	project,
	run,
	runCommand,
	step,
	ydoc,
} from "@nightshift/db/schema";
import type { DecisionNode, Flow, Schedule } from "@nightshift/flows";
import { FLOW_VERSION } from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";
import { and, eq, inArray } from "drizzle-orm";
import { NIGHT_SHIFT, type RowBatch } from "../contract";
import {
	createSpaceDocuments,
	type SpaceDocuments,
	spaceDocumentName,
	spaceProjects,
} from "../documents/space/space-document";
import type { Engine } from "../engine";
import { createRunLog, type RunLog } from "../log/run-log/run-log";
import { START_HOLD_WORDS } from "../runs/walk/domain/start-holds";
import { aloneDirectory } from "../testing/alone-directory";
import {
	commitFile,
	createSandbox,
	expectRunLogsInSync,
	mustGit,
	otherSpace,
	type Sandbox,
	waitFor,
	withDevice,
} from "../testing/test-support";
import { createEngine } from "../wire";
import type { MoveRows } from "./application/ports";
import type { MovedRuns, ProjectsMoved } from "./domain/move";

let sandbox: Sandbox;
let runLogs: RunLog[];
let signal: AbortController;
let documents: SpaceDocuments;
let asked: MovedRuns[];
let followed: ProjectsMoved[];
beforeEach(async () => {
	sandbox = await createSandbox();
	runLogs = [];
	asked = [];
	followed = [];
	signal = new AbortController();
	documents = createSpaceDocuments({
		db: sandbox.db,
		directory: aloneDirectory(sandbox.db),
	});
});
afterEach(async () => {
	signal.abort();
	try {
		await expectRunLogsInSync(sandbox.db, runLogs);
	} finally {
		await documents.flush();
		await sandbox.cleanup();
	}
});

const commands: MoveRows = async (runs) => {
	asked.push(runs);
	return [
		sandbox.db
			.update(runCommand)
			.set({ spaceId: runs.to })
			.where(
				and(
					eq(runCommand.spaceId, runs.from),
					inArray(runCommand.runId, [...runs.runIds]),
				),
			),
	] as unknown as RowBatch;
};

function makeEngine(): Engine {
	const runLog = createRunLog(sandbox.db, {
		walkerId: sandbox.deviceId,
		dataDir: sandbox.dataDir,
	});
	runLogs.push(runLog);
	return createEngine(
		withDevice({
			db: sandbox.db,
			harnesses: { "claude-code": fakeHarness() },
			deviceId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
			scheduler: false,
			spaceDocuments: documents,
			moveRows: [commands],
			projectsMoved: async (move) => {
				followed.push(move);
			},
		}),
		{ runLog, signal: signal.signal },
	);
}

const gate: DecisionNode = {
	id: "ship",
	type: "decision",
	position: { x: 0, y: 0 },
	prompt: "Ship it?",
	options: [{ name: "yes" }, { name: "no" }],
	by: "person",
	decider: "typesafe",
};

const flow: Flow = {
	version: FLOW_VERSION,
	inputs: [],
	outputs: [],
	start: "ship",
	nodes: [gate],
	edges: [],
};

async function stoppedRun(
	engine: Engine,
	projectId: string,
	spaceId: string = sandbox.spaceId,
): Promise<string> {
	const space = engine.space(spaceId, NIGHT_SHIFT);
	const { id } = await space.startRun({ projectId, flow });
	await waitFor(async () => (await space.getRun(id)).status === "waiting", {
		label: "the Gate",
	});
	await space.act(id, { kind: "stop" });
	return id;
}

async function otherRepo(): Promise<string> {
	const path = join(sandbox.root, "other");
	await mkdir(path, { recursive: true });
	await mustGit(path, ["init", "-q", "-b", "main"]);
	await commitFile(path, "README.md");
	return path;
}

describe("a Space move", () => {
	test("moves each Project to its Space in one batch with the rows above the engine and the caller's own; the run log and the documents follow", async () => {
		const engine = makeEngine();
		const mine = engine.space(sandbox.spaceId, NIGHT_SHIFT);
		const platform = await otherSpace(sandbox.db, "Platform");
		const studio = await otherSpace(sandbox.db, "Studio");
		const app = await mine.addProject({ repoPath: sandbox.repoPath });
		const tools = await mine.addProject({ repoPath: await otherRepo() });
		const runId = await stoppedRun(engine, app.id);
		await sandbox.db.insert(runCommand).values({
			id: "command-1",
			spaceId: sandbox.spaceId,
			runId,
			walkerId: sandbox.deviceId,
			kind: "run.stop",
			payload: "{}",
			personId: "someone",
		});

		const moved = await engine.moveProjects({
			from: sandbox.spaceId,
			plan: async () => ({
				projects: {
					[app.id]: { spaceId: platform, projectId: app.id },
					[tools.id]: { spaceId: studio, projectId: tools.id },
				},
			}),
			statements: (done) =>
				[
					sandbox.db
						.update(organization)
						.set({ name: `Moved ${done.runIds.length}` })
						.where(eq(organization.id, sandbox.spaceId)),
				] as unknown as RowBatch,
		});

		expect(moved).toEqual({
			projects: [app.id, tools.id],
			runIds: [runId],
			schedules: 0,
		});
		const spaces = await sandbox.db
			.select({ id: project.id, spaceId: project.spaceId })
			.from(project);
		expect(Object.fromEntries(spaces.map((p) => [p.id, p.spaceId]))).toEqual({
			[app.id]: platform,
			[tools.id]: studio,
		});
		expect(asked).toEqual([
			{ from: sandbox.spaceId, to: platform, runIds: [runId], personMap: {} },
		]);
		const [command] = await sandbox.db.select().from(runCommand);
		expect(command?.spaceId).toBe(platform);
		const [space] = await sandbox.db
			.select({ name: organization.name })
			.from(organization)
			.where(eq(organization.id, sandbox.spaceId));
		expect(space?.name).toBe("Moved 1");
		expect(
			(await engine.space(platform, NIGHT_SHIFT).getRun(runId)).status,
		).toBe("stopped");
		await expect(mine.getRun(runId)).rejects.toThrow(
			"Night Shift cannot find this run.",
		);
		const left = await documents.open(sandbox.spaceId);
		expect(spaceProjects(left).size).toBe(0);
		expect(left.clones.size).toBe(0);
		const onPlatform = await documents.open(platform);
		expect([...spaceProjects(onPlatform).keys()]).toEqual([app.id]);
		expect([...onPlatform.clones.keys()]).toEqual([
			`${app.id}/${sandbox.deviceId}`,
		]);
		const inStudio = await documents.open(studio);
		expect([...spaceProjects(inStudio).keys()]).toEqual([tools.id]);
		expect(followed).toEqual([
			{
				from: sandbox.spaceId,
				projects: {
					[app.id]: { spaceId: platform, projectId: app.id },
					[tools.id]: { spaceId: studio, projectId: tools.id },
				},
			},
		]);
	});

	test("while it plans, no run starts in its Space; one that fails before its batch moves nothing and frees the Space", async () => {
		const engine = makeEngine();
		const mine = engine.space(sandbox.spaceId, NIGHT_SHIFT);
		const platform = await otherSpace(sandbox.db, "Platform");
		const app = await mine.addProject({ repoPath: sandbox.repoPath });
		let started: unknown = null;

		await expect(
			engine.moveProjects({
				from: sandbox.spaceId,
				plan: async () => {
					started = await mine
						.startRun({ projectId: app.id, flow })
						.catch((error: unknown) => error);
					return {
						projects: { [app.id]: { spaceId: platform, projectId: app.id } },
					};
				},
				statements: () => {
					throw new Error("Stopped before the batch.");
				},
			}),
		).rejects.toThrow("Stopped before the batch.");

		expect(started).toBeInstanceOf(Refusal);
		expect((started as Refusal).message).toBe(START_HOLD_WORDS.held);
		const [row] = await sandbox.db
			.select({ spaceId: project.spaceId })
			.from(project);
		expect(row?.spaceId).toBe(sandbox.spaceId);
		expect(spaceProjects(await documents.open(platform)).size).toBe(0);
		const runId = await stoppedRun(engine, app.id);
		expect((await mine.getRun(runId)).status).toBe("stopped");
	});

	test("schedules change through the project's flows before the batch, and the caller's rows see how many", async () => {
		const engine = makeEngine();
		const mine = engine.space(sandbox.spaceId, NIGHT_SHIFT);
		const home = await otherSpace(sandbox.db, "Home");
		const app = await mine.addProject({ repoPath: sandbox.repoPath });
		const schedules: Schedule[] = [
			{ id: "nightly", cron: "0 22 * * *", inputs: {}, enabled: true },
			{ id: "studio", cron: "0 6 * * *", inputs: {}, enabled: false },
		];
		await mine.saveSchedules(app.id, schedules);
		let counted = -1;

		await engine.moveProjects({
			from: sandbox.spaceId,
			plan: async () => ({
				projects: { [app.id]: { spaceId: home, projectId: app.id } },
				schedule: (schedule) =>
					schedule.enabled ? { ...schedule, enabled: false } : schedule,
			}),
			statements: (done) => {
				counted = done.schedules;
				return [];
			},
		});

		expect(counted).toBe(1);
		const listed = await engine.space(home, NIGHT_SHIFT).listSchedules(app.id);
		expect(listed.schedules.map((s) => [s.id, s.enabled])).toEqual([
			["nightly", false],
			["studio", false],
		]);
	});
});

test("no Project comes into a Space while a move takes its Projects, and one under way is seen by the move", async () => {
	const engine = makeEngine();
	const space = engine.space(sandbox.spaceId, NIGHT_SHIFT);
	const underWay = space.addProjectWithoutFolder({ name: "Under way" });
	let seen: string[] = [];
	await engine.moveProjects({
		from: sandbox.spaceId,
		plan: async () => {
			seen = (await space.listProjects()).map((p) => p.name);
			await expect(
				space.addProjectWithoutFolder({ name: "Late" }),
			).rejects.toThrow("moves the projects of this Space now");
			await expect(
				space.addProject({ repoPath: sandbox.repoPath }),
			).rejects.toThrow("moves the projects of this Space now");
			return { projects: {} };
		},
	});
	await underWay;
	expect(seen).toEqual(["Under way"]);
	await space.addProjectWithoutFolder({ name: "After" });
});

describe("forgetting a Space a move emptied", () => {
	async function whatIsLeft(spaceId: string) {
		const count = async (
			table:
				| typeof project
				| typeof clone
				| typeof run
				| typeof step
				| typeof agentSession
				| typeof event
				| typeof keptVariable,
		) =>
			(await sandbox.db.select().from(table).where(eq(table.spaceId, spaceId)))
				.length;
		const [document] = await sandbox.db
			.select({ name: ydoc.name })
			.from(ydoc)
			.where(eq(ydoc.name, spaceDocumentName(spaceId)));
		return {
			projects: await count(project),
			clones: await count(clone),
			runs: await count(run),
			steps: await count(step),
			sessions: await count(agentSession),
			events: await count(event),
			keptValues: await count(keptVariable),
			document: document !== undefined,
		};
	}

	async function twoSpaces(engine: Engine) {
		const team = await otherSpace(sandbox.db, "Team");
		const kept = await otherSpace(sandbox.db, "Kept");
		const app = await engine
			.space(team, NIGHT_SHIFT)
			.addProject({ repoPath: sandbox.repoPath });
		const tools = await engine
			.space(kept, NIGHT_SHIFT)
			.addProject({ repoPath: await otherRepo() });
		const teamRun = await stoppedRun(engine, app.id, team);
		const keptRun = await stoppedRun(engine, tools.id, kept);
		for (const spaceId of [team, kept]) {
			await engine.logMemberChange({
				kind: "joined",
				spaceId,
				personId: "ada",
				role: "member",
				by: null,
			});
		}
		await documents.flush();
		return { team, kept, app, tools, teamRun, keptRun };
	}

	test("once a move emptied it, its facts of no run and its document go; the Space its runs went to and another Space keep everything", async () => {
		const engine = makeEngine();
		const { team, kept, app, tools, teamRun, keptRun } =
			await twoSpaces(engine);
		const platform = await otherSpace(sandbox.db, "Platform");
		await engine.moveProjects({
			from: team,
			plan: async () => ({
				projects: { [app.id]: { spaceId: platform, projectId: app.id } },
			}),
		});
		await sandbox.db.delete(organization).where(eq(organization.id, team));
		const keptBefore = await whatIsLeft(kept);
		const platformBefore = await whatIsLeft(platform);
		expect(await whatIsLeft(team)).toMatchObject({
			projects: 0,
			runs: 0,
			events: 1,
			document: true,
		});

		expect(await engine.forgetSpace(team)).toBe(true);

		const nothing = {
			projects: 0,
			clones: 0,
			runs: 0,
			steps: 0,
			sessions: 0,
			events: 0,
			keptValues: 0,
			document: false,
		};
		expect(await whatIsLeft(team)).toEqual(nothing);
		expect(await whatIsLeft(platform)).toEqual(platformBefore);
		expect(platformBefore).toMatchObject({ projects: 1, runs: 1 });
		expect(
			(await engine.space(platform, NIGHT_SHIFT).getRun(teamRun)).status,
		).toBe("stopped");
		const onPlatform = await documents.open(platform);
		expect([...spaceProjects(onPlatform).keys()]).toEqual([app.id]);
		expect(await whatIsLeft(kept)).toEqual(keptBefore);
		expect(keptBefore).toMatchObject({ projects: 1, runs: 1, document: true });
		expect((await engine.space(kept, NIGHT_SHIFT).getRun(keptRun)).status).toBe(
			"stopped",
		);
		const inKept = await documents.open(kept);
		expect([...spaceProjects(inKept).keys()]).toEqual([tools.id]);

		expect(await engine.forgetSpace(team)).toBe(true);
		expect(await whatIsLeft(team)).toEqual(nothing);
		expect(await whatIsLeft(kept)).toEqual(keptBefore);
	});
});
