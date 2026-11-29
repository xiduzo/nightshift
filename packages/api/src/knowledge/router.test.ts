import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Role } from "@nightshift/auth";
import { event } from "@nightshift/db/schema";
import { createEngine, type Engine, NIGHT_SHIFT } from "@nightshift/engine";
import {
	createSandbox,
	joinSpace,
	type Sandbox,
	testKnowledge,
	waitFor,
	withDevice,
} from "@nightshift/engine/testing";
import { iso, now } from "@nightshift/time";
import { call, ORPCError } from "@orpc/server";

import { appRouter } from "../router";
import { accessAs, testContext } from "../testing/context";

/**
 * The Knowledge page's procedures over a real Space on this computer: who
 * may ask what (ADR 4), and that each procedure carries its input to the
 * one door and its answer back. What the door does is the engine's
 * (`knowledge.test.ts`, `sources.test.ts`).
 */

let sandbox: Sandbox;
let engine: Engine;
let built: ReturnType<typeof testKnowledge>;
let projectId: string;
/** What the door told the open screens: the Space and the project. */
let told: [string, string][];

beforeEach(async () => {
	sandbox = await createSandbox();
	told = [];
	built = testKnowledge(sandbox, {
		pageWaitMs: 5_000,
		notifications: {
			learningsChanged: async (spaceId, project) => {
				told.push([spaceId, project]);
			},
		},
	});
	engine = createEngine(
		withDevice({
			db: sandbox.db,
			dataDir: sandbox.dataDir,
			harnesses: {},
			knowledge: built.knowledge,
		}),
	);
	({ id: projectId } = await engine
		.space(sandbox.spaceId, NIGHT_SHIFT)
		.addProject({ repoPath: sandbox.repoPath }));
	// The Persons who ask are Members of the Space: the engine checks that too.
	for (const role of ["owner", "member", "viewer"] as const) {
		await joinSpace(sandbox.db, sandbox.spaceId, role, role);
	}
});
afterEach(async () => {
	built.close();
	await engine.dispose();
	await sandbox.cleanup();
});

/** A request of `personId` in the sandbox's Space; "owner" owns this computer. */
function context(personId: string, role: Role = "member") {
	return testContext({
		access: accessAs({ personId, spaceId: sandbox.spaceId, role }),
		daemon: {
			device: { id: sandbox.deviceId, name: "test", ownerId: "owner" },
		},
		engine,
		knowledge: built.knowledge,
	});
}

async function putFile(path: string, text: string) {
	const abs = join(built.folder(projectId), path);
	await mkdir(dirname(abs), { recursive: true });
	await writeFile(abs, text);
}

const webSource = {
	kit: "kit:knowledge/web" as const,
	inputs: { urls: "https://example.org" },
};

describe("knowledge.get", () => {
	test("says what the person may do: by role, and schedules for this computer's owner", async () => {
		const asMember = await call(
			appRouter.knowledge.get,
			{ projectId },
			{ context: context("member", "member") },
		);
		expect(asMember.can).toEqual({
			save: true,
			remove: true,
			startRuns: true,
			schedules: false,
		});
		const asOwner = await call(
			appRouter.knowledge.get,
			{ projectId },
			{ context: context("owner", "owner") },
		);
		expect(asOwner.can.schedules).toBe(true);
	});

	test("says how many kept notes a step gets at most, as the engine limits them", async () => {
		const page = await call(
			appRouter.knowledge.get,
			{ projectId },
			{ context: context("member", "member") },
		);
		expect(page.notesPerStep).toBe(12);
	});

	test("says whether the key of the page reader is saved on this computer", async () => {
		const ready = async () =>
			(
				await call(
					appRouter.knowledge.get,
					{ projectId },
					{ context: context("member") },
				)
			).readerReady;
		expect(await ready()).toBe(true);
		await call(
			appRouter.knowledge.setReader,
			{ projectId, reader: { kind: "firecrawl" } },
			{ context: context("member") },
		);
		// No secret store here: FIRECRAWL_API_KEY is not saved.
		expect(await ready()).toBe(false);
	});

	test("any Member of the Space reads the files and the sources, and only of its projects", async () => {
		await call(
			appRouter.knowledge.saveSource,
			{ projectId, source: webSource, keepUpToDate: { cron: "0 6 * * *" } },
			{ context: context("owner") },
		);
		await putFile("web/a.md", "# A\n");
		const got = await call(
			appRouter.knowledge.get,
			{ projectId },
			{ context: context("viewer", "viewer") },
		);
		expect(got.files.map((f) => f.path)).toEqual(["web/a.md"]);
		expect(got.syncs).toEqual([
			{
				flow: "knowledge-web-pages",
				kits: ["kit:knowledge/web"],
				source: {
					kit: "kit:knowledge/web",
					inputs: { urls: "https://example.org", folder: "web" },
				},
				computer: null,
				schedule: { cron: "0 6 * * *", enabled: true },
				lastRun: null,
				health: null,
				may: { sync: false, edit: false, remove: false, removeFiles: false },
			},
		]);
		expect(got.can).toEqual({
			save: false,
			remove: false,
			startRuns: false,
			schedules: false,
		});
		await expect(
			call(
				appRouter.knowledge.get,
				{ projectId: "p9" },
				{ context: context("viewer", "viewer") },
			),
		).rejects.toBeInstanceOf(ORPCError);
	});
});

describe("knowledge.saveSource, removeSource and syncSource", () => {
	test("a schedule is the owner's of this computer, a source is for a role that saves flows", async () => {
		await expect(
			call(
				appRouter.knowledge.saveSource,
				{ projectId, source: webSource, keepUpToDate: { cron: "0 6 * * *" } },
				{ context: context("member") },
			),
		).rejects.toThrow("Only the owner of this computer");
		await expect(
			call(
				appRouter.knowledge.saveSource,
				{ projectId, source: webSource },
				{ context: context("viewer", "viewer") },
			),
		).rejects.toBeInstanceOf(ORPCError);
		const saved = await call(
			appRouter.knowledge.saveSource,
			{ projectId, source: webSource },
			{ context: context("member") },
		);
		expect(saved).toEqual({ name: "knowledge-web-pages", issues: [] });
		await expect(
			call(
				appRouter.knowledge.saveSource,
				{ projectId, source: { kit: "kit:knowledge/web", inputs: {} } },
				{ context: context("member") },
			),
		).rejects.toThrow("Fill in Pages.");
	});

	test("removing files asks a role that may start runs; removing a schedule asks the owner", async () => {
		const { name } = await call(
			appRouter.knowledge.saveSource,
			{ projectId, source: webSource, keepUpToDate: { cron: "0 6 * * *" } },
			{ context: context("owner") },
		);
		await putFile("web/a.md", "# A\n");
		await call(
			appRouter.knowledge.get,
			{ projectId },
			{ context: context("owner") },
		);
		await expect(
			call(
				appRouter.knowledge.removeSource,
				{ projectId, name, removeFiles: true },
				{ context: context("viewer", "viewer") },
			),
		).rejects.toBeInstanceOf(ORPCError);
		await expect(
			call(
				appRouter.knowledge.removeSource,
				{ projectId, name, removeFiles: true },
				{ context: context("member") },
			),
		).rejects.toThrow("Only the owner of this computer");
		expect(
			await call(
				appRouter.knowledge.removeSource,
				{ projectId, name, removeFiles: true },
				{ context: context("owner") },
			),
		).toEqual({ removedFiles: 1 });
		await expect(
			call(
				appRouter.knowledge.removeSource,
				{ projectId, name, removeFiles: false },
				{ context: context("owner") },
			),
		).rejects.toThrow("no such source");
	});

	test("a viewer may not sync a source", async () => {
		const { name } = await call(
			appRouter.knowledge.saveSource,
			{ projectId, source: webSource },
			{ context: context("owner") },
		);
		await expect(
			call(
				appRouter.knowledge.syncSource,
				{ projectId, name },
				{ context: context("viewer", "viewer") },
			),
		).rejects.toBeInstanceOf(ORPCError);
	});
});

describe("knowledge.files", () => {
	test("any Member gets the files of a project of the Space, and only those", async () => {
		await putFile("wiki/deploy.md", "# Deploy\n");
		const ctx = context("viewer", "viewer");
		expect(
			(
				await call(appRouter.knowledge.files, { projectId }, { context: ctx })
			).map((file) => [file.path, file.size]),
		).toEqual([["wiki/deploy.md", 9]]);
		await expect(
			call(appRouter.knowledge.files, { projectId: "p9" }, { context: ctx }),
		).rejects.toBeInstanceOf(ORPCError);
	});
});

describe("knowledge.search and knowledge.read", () => {
	test("search gives the hits of a project of the Space, and refuses another", async () => {
		await putFile("wiki/deploy.md", "# Deploy\n\nRolling updates.\n");
		const hits = await call(
			appRouter.knowledge.search,
			{ projectId, query: "deploy", limit: 5 },
			{ context: context("viewer", "viewer") },
		);
		expect(hits.map((h) => h.path)).toEqual(["wiki/deploy.md"]);
		expect(hits[0]).toMatchObject({
			section: "Deploy",
			line: 1,
			found: ["words"],
		});
		await expect(
			call(
				appRouter.knowledge.search,
				{ projectId: "p9", query: "x" },
				{ context: context("viewer", "viewer") },
			),
		).rejects.toBeInstanceOf(ORPCError);
	});

	test("meaning says whether search finds by meaning on this computer, and refuses another project", async () => {
		const ctx = context("viewer", "viewer");
		expect(
			await call(appRouter.knowledge.meaning, { projectId }, { context: ctx }),
		).toEqual({
			state: "off",
			model: null,
			done: 0,
			total: 0,
			where: null,
			percent: null,
		});
		await expect(
			call(appRouter.knowledge.meaning, { projectId: "p9" }, { context: ctx }),
		).rejects.toBeInstanceOf(ORPCError);
	});

	test("read gives one file of the knowledge, or null, and refuses a project of another Space", async () => {
		await putFile("wiki/deploy.md", "# Deploy\n");
		const ctx = context("viewer", "viewer");
		const file = await call(
			appRouter.knowledge.read,
			{ projectId, path: "wiki/deploy.md" },
			{ context: ctx },
		);
		expect(file).toMatchObject({ title: "Deploy", text: "# Deploy\n" });
		expect(
			await call(
				appRouter.knowledge.read,
				{ projectId, path: "nope.md" },
				{ context: ctx },
			),
		).toBeNull();
		await expect(
			call(
				appRouter.knowledge.read,
				{ projectId: "p9", path: "wiki/deploy.md" },
				{ context: ctx },
			),
		).rejects.toBeInstanceOf(ORPCError);
	});

	test("an agent's search and read say so; the page's do not", async () => {
		await putFile("wiki/deploy.md", "# Deploy\n");
		const ctx = context("viewer", "viewer");
		const uses = async () =>
			(await sandbox.db.select().from(event)).filter((row) =>
				row.type.startsWith("Knowledge"),
			);
		await call(
			appRouter.knowledge.search,
			{ projectId, query: "deploy" },
			{ context: ctx },
		);
		await call(
			appRouter.knowledge.read,
			{ projectId, path: "wiki/deploy.md" },
			{ context: ctx },
		);
		expect(await uses()).toEqual([]);
		await call(
			appRouter.knowledge.search,
			{ projectId, query: "deploy", agent: true },
			{ context: ctx },
		);
		await call(
			appRouter.knowledge.read,
			{ projectId, path: "wiki/deploy.md", agent: true },
			{ context: ctx },
		);
		expect((await uses()).map((row) => row.type).sort()).toEqual([
			"KnowledgeRead",
			"KnowledgeSearched",
		]);
	});
});

describe("knowledge.graph", () => {
	test("any Member gets the Map of a project of the Space, and only of those", async () => {
		await putFile("wiki/one.md", "The momentum and more momentum.");
		await putFile("wiki/two.md", "This is about momentum too.");
		const graph = await call(
			appRouter.knowledge.graph,
			{ projectId },
			{ context: context("viewer", "viewer") },
		);
		expect(graph.nodes.map((node) => node.id)).toEqual(
			expect.arrayContaining(["file:wiki/one.md", "topic:momentum"]),
		);
		await expect(
			call(
				appRouter.knowledge.graph,
				{ projectId: "p9" },
				{ context: context("member") },
			),
		).rejects.toBeInstanceOf(ORPCError);
	});
});

describe("knowledge.markNotTopic", () => {
	test("takes a word off the Map for a role that may start runs, and only that role", async () => {
		await putFile("wiki/one.md", "The momentum here.");
		await putFile("wiki/two.md", "More momentum there.");
		await expect(
			call(
				appRouter.knowledge.markNotTopic,
				{ projectId, word: "momentum", notTopic: true },
				{ context: context("viewer", "viewer") },
			),
		).rejects.toBeInstanceOf(ORPCError);
		expect(
			await call(
				appRouter.knowledge.markNotTopic,
				{ projectId, word: " momentum ", notTopic: true },
				{ context: context("member") },
			),
		).toEqual(["momentum"]);
		const map = await call(
			appRouter.knowledge.graph,
			{ projectId },
			{ context: context("viewer", "viewer") },
		);
		expect(map.notTopics).toEqual(["momentum"]);
		expect(map.nodes.map((node) => node.id)).not.toContain("topic:momentum");
		await expect(
			call(
				appRouter.knowledge.markNotTopic,
				{ projectId: "p9", word: "momentum", notTopic: true },
				{ context: context("member") },
			),
		).rejects.toBeInstanceOf(ORPCError);
	});
});

describe("knowledge.use", () => {
	test("any Member gets how agents used the files, and only of a project of the Space", async () => {
		const ctx = context("viewer", "viewer");
		expect(
			await call(appRouter.knowledge.use, { projectId }, { context: ctx }),
		).toMatchObject({ runsUsedIt: false, files: [] });
		await expect(
			call(appRouter.knowledge.use, { projectId: "p9" }, { context: ctx }),
		).rejects.toBeInstanceOf(ORPCError);
	});
});

describe("knowledge.questions and knowledge.markQuestion", () => {
	test("any Member lists the questions; marking one asks a role that may start runs", async () => {
		await putFile("wiki/deploy.md", "# Deploy\n");
		await expect(
			call(
				appRouter.knowledge.markQuestion,
				{ projectId, query: "deploy", answers: ["wiki/deploy.md"] },
				{ context: context("viewer", "viewer") },
			),
		).rejects.toBeInstanceOf(ORPCError);
		const set = await call(
			appRouter.knowledge.markQuestion,
			{ projectId, query: "deploy", answers: ["wiki/deploy.md"] },
			{ context: context("member") },
		);
		expect(set).toMatchObject([
			{ query: "deploy", answers: ["wiki/deploy.md"], by: "member" },
		]);
		expect(
			await call(
				appRouter.knowledge.questions,
				{ projectId, limit: 5 },
				{ context: context("viewer", "viewer") },
			),
		).toMatchObject({ asked: [], set: [{ query: "deploy" }] });
	});
});

describe("knowledge.evaluate and knowledge.setMeaning", () => {
	test("any Member evaluates; turning search by meaning off asks a role that may start runs", async () => {
		await putFile("wiki/deploy.md", "# Deploy\n");
		await built.knowledge.markQuestion(NIGHT_SHIFT, {
			spaceId: "space-1",
			projectId,
			query: "deploy",
			answers: ["wiki/deploy.md"],
			by: "member",
		});
		expect(
			await call(
				appRouter.knowledge.evaluate,
				{ projectId },
				{ context: context("viewer", "viewer") },
			),
		).toMatchObject({ questions: 1, advice: "unavailable" });
		await expect(
			call(
				appRouter.knowledge.setMeaning,
				{ projectId, on: false },
				{ context: context("viewer", "viewer") },
			),
		).rejects.toBeInstanceOf(ORPCError);
		expect(
			await call(
				appRouter.knowledge.setMeaning,
				{ projectId, on: false },
				{ context: context("member") },
			),
		).toMatchObject({ state: "off" });
	});
});

describe("knowledge.learnings, keepLearning and deleteLearning", () => {
	test("carry the notes close to each note, on the list and on the Review page", async () => {
		let heard = 0;
		const close = testKnowledge(sandbox, {
			pageWaitMs: 5_000,
			archive: built.archive,
			synced: built.synced,
			folderLocks: built.folderLocks,
			notifications: {
				learningsChanged: async () => {
					heard++;
				},
			},
			// Every note is the same to this model.
			meaning: {
				model: "fake",
				embeddings: {
					embedDocuments: async (texts) => texts.map(() => [1, 0]),
					embedQuery: async () => [1, 0],
				},
				query: (text) => text,
				ready: async () => "ready",
				closeNotesAt: 0.9,
			},
		});
		try {
			const asked = {
				...context("viewer", "viewer"),
				knowledge: close.knowledge,
			};
			await putFile("learnings/proposed/run-1.s1.md", "- Use bun.\n");
			await putFile("learnings/proposed/run-2.s1.md", "- bun it is.\n");
			await call(appRouter.knowledge.get, { projectId }, { context: asked });
			heard = 0;

			await call(appRouter.knowledge.learnings, undefined, { context: asked });
			await waitFor(() => heard > 0, { label: "the vectors" });

			const waiting = await call(appRouter.knowledge.learnings, undefined, {
				context: asked,
			});
			const expected = {
				"run-1.s1.md": [
					[
						{
							id: "run-2.s1.md",
							note: "bun it is.",
							kept: false,
							similarity: 1,
						},
					],
				],
				"run-2.s1.md": [
					[{ id: "run-1.s1.md", note: "Use bun.", kept: false, similarity: 1 }],
				],
			};
			expect(Object.fromEntries(waiting.map((w) => [w.id, w.nearTo]))).toEqual(
				expected,
			);
			const tasks = await call(
				appRouter.knowledge.review,
				{ projectId },
				{ context: asked },
			);
			expect(
				Object.fromEntries(
					tasks.flatMap((task) =>
						task.kind === "learning"
							? [[task.learning.id, task.learning.nearTo]]
							: [],
					),
				),
			).toEqual(expected);
		} finally {
			close.close();
		}
	});

	test("any Member lists what waits; keeping or deleting asks a role that may start runs and tells the open screens", async () => {
		await putFile(
			"learnings/proposed/run-1.s1.md",
			"# Learnings of run run-1\n\n- Use bun.\n- Tests run with bun.\n",
		);
		await putFile(
			"learnings/proposed/run-2.md",
			"- The API is in packages/api.\n",
		);
		// The page's read publishes this computer's folder to the Space.
		await call(
			appRouter.knowledge.get,
			{ projectId },
			{ context: context("viewer", "viewer") },
		);
		const asked = (personId: string, role: Role) => context(personId, role);
		// The read above published what waits: the screens heard that.
		expect(told).toEqual([[sandbox.spaceId, projectId]]);
		told.length = 0;

		const waiting = await call(appRouter.knowledge.learnings, undefined, {
			context: asked("viewer", "viewer"),
		});
		expect(
			waiting.map((w) => [w.projectId, w.id, w.runId, w.stepId, w.notes]),
		).toEqual(
			expect.arrayContaining([
				[
					projectId,
					"run-1.s1.md",
					"run-1",
					"s1",
					["Use bun.", "Tests run with bun."],
				],
				[projectId, "run-2.md", "run-2", null, ["The API is in packages/api."]],
			]),
		);
		expect(waiting).toHaveLength(2);
		// What the screen offers follows what the server allows below.
		expect(waiting.map((w) => w.mayDecide)).toEqual([false, false]);
		const forMember = await call(appRouter.knowledge.learnings, undefined, {
			context: asked("member", "member"),
		});
		expect(forMember.map((w) => w.mayDecide)).toEqual([true, true]);
		const tasks = await call(
			appRouter.knowledge.review,
			{ projectId },
			{ context: asked("viewer", "viewer") },
		);
		expect(tasks.map((t) => [t.kind, t.id, t.node])).toEqual(
			expect.arrayContaining([
				["learning", "learning:run-1.s1.md", "learning:run-1.s1.md"],
				["learning", "learning:run-2.md", "learning:run-2.md"],
			]),
		);
		expect(tasks).toHaveLength(2);
		await expect(
			call(
				appRouter.knowledge.learnings,
				{ projectId: "p9" },
				{ context: asked("viewer", "viewer") },
			),
		).rejects.toBeInstanceOf(ORPCError);

		await expect(
			call(
				appRouter.knowledge.keepLearning,
				{ projectId, id: "run-1.s1.md" },
				{ context: asked("viewer", "viewer") },
			),
		).rejects.toBeInstanceOf(ORPCError);
		await call(
			appRouter.knowledge.keepLearning,
			{ projectId, id: "run-1.s1.md" },
			{ context: asked("member", "member") },
		);
		await call(
			appRouter.knowledge.deleteLearning,
			{ projectId, id: "run-2.md" },
			{ context: asked("member", "member") },
		);
		expect(told).toEqual([
			[sandbox.spaceId, projectId],
			[sandbox.spaceId, projectId],
		]);
		await expect(
			call(
				appRouter.knowledge.deleteLearning,
				{ projectId, id: "run-2.md" },
				{ context: asked("member", "member") },
			),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
		expect(
			await call(
				appRouter.knowledge.learnings,
				{ projectId },
				{ context: asked("viewer", "viewer") },
			),
		).toEqual([]);
		const got = await call(
			appRouter.knowledge.get,
			{ projectId },
			{ context: context("viewer", "viewer") },
		);
		expect(got.proposed).toBe(0);
		expect(
			await call(
				appRouter.knowledge.review,
				{ projectId },
				{ context: asked("viewer", "viewer") },
			),
		).toEqual([]);
		expect(got.files.map((f) => f.path)).toContain(
			"learnings/accepted/run-1.s1.md",
		);
	});
});

describe("knowledge.settleNote and knowledge.tell", () => {
	test("check one note at a time, ask a role that may start runs, and mark who decided", async () => {
		await putFile(
			"learnings/proposed/run-1.s1.md",
			"# Learnings of run run-1\n\n- Use bun.\n- Tests run with bun.\n- The API is in packages/api.\n",
		);
		await call(
			appRouter.knowledge.get,
			{ projectId },
			{ context: context("viewer", "viewer") },
		);
		const note = { projectId, learningId: "run-1.s1.md" };
		const notes = async () =>
			(
				await call(
					appRouter.knowledge.learnings,
					{ projectId },
					{ context: context("viewer", "viewer") },
				)
			).flatMap((learning) => learning.notes);

		await expect(
			call(
				appRouter.knowledge.settleNote,
				{ ...note, index: 0, decision: "keep" },
				{ context: context("viewer", "viewer") },
			),
		).rejects.toBeInstanceOf(ORPCError);
		await expect(
			call(
				appRouter.knowledge.tell,
				{ projectId, note: "Deploys wait." },
				{ context: context("viewer", "viewer") },
			),
		).rejects.toBeInstanceOf(ORPCError);

		await call(
			appRouter.knowledge.settleNote,
			{ ...note, index: 0, note: "Use bun.", decision: "keep" },
			{ context: context("member", "member") },
		);
		// Seen at 2 before the first went: found by its text.
		await call(
			appRouter.knowledge.tell,
			{
				projectId,
				note: "The API is in packages/api/src.",
				replaces: { ...note, index: 2, note: "The API is in packages/api." },
			},
			{ context: context("member", "member") },
		);
		expect(await notes()).toEqual(["Tests run with bun."]);
		await expect(
			call(
				appRouter.knowledge.settleNote,
				{ ...note, index: 0, note: "Use bun.", decision: "delete" },
				{ context: context("member", "member") },
			),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
		await call(
			appRouter.knowledge.settleNote,
			{ ...note, index: 0, decision: "delete" },
			{ context: context("member", "member") },
		);
		expect(await notes()).toEqual([]);

		const folder = built.folder(projectId);
		const today = iso(now()).slice(0, 10);
		expect(
			await readFile(join(folder, "learnings/accepted/run-1.s1.md"), "utf8"),
		).toBe(
			`# Learnings of run run-1\n\n- Use bun.\n  Kept by Ada on ${today}.\n`,
		);
		expect(
			await readFile(join(folder, "learnings/accepted/told-member.md"), "utf8"),
		).toContain(
			`- The API is in packages/api/src.\n  Told by Ada on ${today}.\n`,
		);
		const got = await call(
			appRouter.knowledge.get,
			{ projectId },
			{ context: context("viewer", "viewer") },
		);
		expect(got.proposed).toBe(0);
		expect(got.files.map((f) => f.path)).toEqual(
			expect.arrayContaining([
				"learnings/accepted/run-1.s1.md",
				"learnings/accepted/told-member.md",
			]),
		);
	});
});

describe("the kept notes (ADR 48)", () => {
	test("every Member lists them, and a role that may start runs retires, restores and moves one", async () => {
		const member = { context: context("member", "member") };
		const viewer = { context: context("viewer", "viewer") };
		await call(
			appRouter.knowledge.tell,
			{ projectId, note: "Deploys wait." },
			member,
		);
		const [kept] = await call(
			appRouter.knowledge.keptLearnings,
			{ projectId },
			viewer,
		);
		expect(kept).toMatchObject({
			text: "Deploys wait.",
			scope: { kind: "project" },
			by: "Ada",
			how: "told",
			file: "learnings/accepted/told-member.md",
			given: 0,
			lastGivenAt: null,
			doubt: null,
			mayDecide: false,
		});
		const note = { projectId, file: kept?.file ?? "", id: kept?.id ?? "" };

		await expect(
			call(appRouter.knowledge.retireNote, note, viewer),
		).rejects.toBeInstanceOf(ORPCError);
		await expect(
			call(
				appRouter.knowledge.moveNote,
				{ ...note, scope: { kind: "flow", flow: "no-such-flow" } },
				member,
			),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });

		await call(appRouter.knowledge.retireNote, note, member);
		expect(
			await call(appRouter.knowledge.keptLearnings, { projectId }, viewer),
		).toEqual([]);
		// A second retire finds no such note.
		await expect(
			call(appRouter.knowledge.retireNote, note, member),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
		const [retired] = await call(
			appRouter.knowledge.retiredLearnings,
			{ projectId },
			member,
		);
		expect(retired).toMatchObject({
			text: "Deploys wait.",
			file: "learnings/retired/told-member.md",
			retiredBy: "Ada",
			replaced: false,
			mayDecide: true,
		});
		const got = await call(appRouter.knowledge.get, { projectId }, viewer);
		expect(got.files.map((f) => f.path)).not.toContain(retired?.file);

		await expect(
			call(
				appRouter.knowledge.restoreNote,
				{ ...note, file: retired?.file ?? "" },
				viewer,
			),
		).rejects.toBeInstanceOf(ORPCError);
		await call(
			appRouter.knowledge.restoreNote,
			{ ...note, file: retired?.file ?? "" },
			member,
		);
		expect(
			await call(appRouter.knowledge.keptLearnings, { projectId }, viewer),
		).toMatchObject([{ text: "Deploys wait.", file: note.file }]);
		expect(
			await call(appRouter.knowledge.retiredLearnings, { projectId }, viewer),
		).toEqual([]);
	});
});
