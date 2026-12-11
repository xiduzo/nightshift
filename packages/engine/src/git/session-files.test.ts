import {
	afterEach,
	beforeEach,
	describe,
	expect,
	setDefaultTimeout,
	test,
} from "bun:test";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
	commitFile,
	createSandbox,
	mustGit,
	type Sandbox,
} from "../testing/test-support";
import {
	createWorktree,
	pullRunBranch,
	pushRunBranch,
	restoreWorktree,
} from "./worktrees";

setDefaultTimeout(30_000);

const LEFT = [
	".tanstack-mcp-bridge-claude-code-1795980698246-i0u0nh.json",
	"tanstack-claude-run-claude-code-1795980698246-i0u0nh.mjs",
	"tanstack-claude-argv-claude-code-1795980698246-i0u0nh.json",
	"tanstack-output-schema-claude-code-1795980698246-i0u0nh.json",
	".tanstack-output-schema-codex-1795980698246-i0u0nh.json",
	".tanstack-projected-5f2a9c",
];

const shortId = "abcdef12";
const own = `nightshift/${shortId}`;

let sandbox: Sandbox;
let a: string;
let b: string;
let copyA: string;
beforeEach(async () => {
	sandbox = await createSandbox();
	const origin = join(sandbox.root, "origin.git");
	await mustGit(sandbox.root, ["init", "-q", "--bare", "-b", "main", origin]);
	a = sandbox.repoPath;
	await mustGit(a, ["remote", "add", "origin", origin]);
	await mustGit(a, ["push", "-q", "origin", "HEAD"]);
	b = join(sandbox.root, "there", "clone");
	await mkdir(join(sandbox.root, "there"));
	await mustGit(sandbox.root, ["clone", "-q", origin, b]);
	copyA = (await createWorktree({ repoPath: a, shortId })).worktreePath;
});
afterEach(async () => {
	await sandbox.cleanup();
});

const leave = (cwd: string, names: readonly string[] = LEFT) =>
	Promise.all(names.map((name) => writeFile(join(cwd, name), "{}\n")));
const status = (cwd: string) => mustGit(cwd, ["status", "--porcelain"]);
const there = (cwd: string, names: readonly string[] = LEFT) =>
	names.filter((name) => existsSync(join(cwd, name)));
const excludePath = async (cwd: string) =>
	resolve(cwd, await mustGit(cwd, ["rev-parse", "--git-path", "info/exclude"]));
const excludeOf = async (cwd: string) =>
	readFile(await excludePath(cwd), "utf8");
const sessionLines = (text: string) =>
	text.split("\n").filter((line) => line.includes("tanstack"));

async function forget(cwd: string) {
	await writeFile(await excludePath(cwd), "# a person's own lines\n/mine.log");
}

describe("the files of an agent's session in a run's copy", () => {
	test("git does not see them in a new copy, and an agent that adds all files does not commit them", async () => {
		await leave(copyA);
		expect(await status(copyA)).toBe("");
		await writeFile(join(copyA, "work.txt"), "work\n");
		await mustGit(copyA, ["add", "-A"]);
		expect(await status(copyA)).toBe("A  work.txt");
	});

	test("a project file with a name that only looks the same stays in git's view", async () => {
		const near = [
			"tanstack-notes.md",
			"tanstack-claude-run.md",
			"tanstack-claude-argv-x.txt",
		];
		await leave(copyA, near);
		await mkdir(join(copyA, "docs"));
		await leave(join(copyA, "docs"), ["tanstack-claude-argv-x.json"]);
		expect((await status(copyA)).split("\n").sort()).toEqual([
			"?? docs/",
			"?? tanstack-claude-argv-x.txt",
			"?? tanstack-claude-run.md",
			"?? tanstack-notes.md",
		]);
	});

	test("the clone names each of them once, after more copies, and keeps a person's own lines", async () => {
		await forget(a);
		await Promise.all(
			["11111111", "22222222", "33333333"].map((id) =>
				createWorktree({ repoPath: a, shortId: id }),
			),
		);
		const text = await excludeOf(a);
		expect(text.startsWith("# a person's own lines\n/mine.log\n")).toBe(true);
		expect(sessionLines(text).sort()).toEqual(
			[
				"/.tanstack-mcp-bridge-*.json",
				"/.tanstack-output-schema-*.json",
				"/.tanstack-projected-*",
				"/tanstack-claude-argv-*.json",
				"/tanstack-claude-run-*.mjs",
				"/tanstack-output-schema-*.json",
			].sort(),
		);
	});
});

describe("a hand-off after a session that left its files", () => {
	for (const name of LEFT) {
		test(`${name}: the work goes on, and the file is gone`, async () => {
			await commitFile(copyA, "work.txt");
			await leave(copyA, [name]);
			const sent = await pushRunBranch(copyA, own);
			expect(sent.branch).toBe(own);
			expect(there(copyA)).toEqual([]);
		});
	}

	test("a copy from before the clone named them hands on too", async () => {
		await forget(a);
		await commitFile(copyA, "work.txt");
		await leave(copyA);
		await pushRunBranch(copyA, own);
		expect(there(copyA)).toEqual([]);
		expect(sessionLines(await excludeOf(a))).toHaveLength(LEFT.length);
	});

	test("the copy on the device that takes the work may hold them", async () => {
		await commitFile(copyA, "work.txt");
		const first = await pushRunBranch(copyA, own);
		const copyB = (await pullRunBranch({ repoPath: b, shortId, ...first }))
			.worktreePath;
		await forget(b);
		await leave(copyB);
		await commitFile(copyA, "more.txt");
		const sent = await pushRunBranch(copyA, own);
		await pullRunBranch({ repoPath: b, shortId, ...sent });
		expect(existsSync(join(copyB, "more.txt"))).toBe(true);
		expect(there(copyB)).toEqual([]);
	});

	test("a copy that the hand-off makes does not show them to git", async () => {
		await commitFile(copyA, "work.txt");
		const sent = await pushRunBranch(copyA, own);
		const copyB = (await pullRunBranch({ repoPath: b, shortId, ...sent }))
			.worktreePath;
		await leave(copyB);
		expect(await status(copyB)).toBe("");
	});

	test("a copy that is made again does not show them to git", async () => {
		await mustGit(a, ["worktree", "remove", "--force", copyA]);
		await forget(a);
		const back = await restoreWorktree({
			repoPath: a,
			shortId,
			baseRef: "HEAD",
			workGone: null,
		});
		expect(back?.worktreePath).toBe(copyA);
		await leave(copyA);
		expect(await status(copyA)).toBe("");
	});

	test("work of the project that is not committed still stops it, with the same words", async () => {
		await leave(copyA);
		await writeFile(join(copyA, "tanstack-notes.md"), "notes\n");
		await writeFile(join(copyA, "loose.txt"), "loose\n");
		await expect(pushRunBranch(copyA, own)).rejects.toThrow(
			"The run's copy of the project has changes that are not committed (loose.txt, tanstack-notes.md). Night Shift does not commit for you, so the work cannot move to the next device. Make the step before commit its work.",
		);
		expect(there(copyA, ["tanstack-notes.md", "loose.txt"])).toEqual([
			"tanstack-notes.md",
			"loose.txt",
		]);
	});

	test("work that is not committed on the device that takes it still stops it, with the same words", async () => {
		await commitFile(copyA, "work.txt");
		const first = await pushRunBranch(copyA, own);
		const copyB = (await pullRunBranch({ repoPath: b, shortId, ...first }))
			.worktreePath;
		await leave(copyB);
		await writeFile(join(copyB, "tanstack-notes.md"), "notes\n");
		await commitFile(copyA, "more.txt");
		const sent = await pushRunBranch(copyA, own);
		await expect(
			pullRunBranch({ repoPath: b, shortId, ...sent }),
		).rejects.toThrow(
			"The run's copy of the project on this device has changes that are not committed (tanstack-notes.md). Commit or discard them there first.",
		);
		expect(existsSync(join(copyB, "tanstack-notes.md"))).toBe(true);
	});

	test("a file of the project with such a name, that the project committed, stays", async () => {
		const name = "tanstack-claude-run-ours.mjs";
		await writeFile(join(a, name), "ours\n");
		await mustGit(a, ["add", "--force", name]);
		await mustGit(a, [
			"-c",
			"user.name=Test",
			"-c",
			"user.email=test@nightshift.invalid",
			"-c",
			"commit.gpgsign=false",
			"commit",
			"-q",
			"-m",
			"ours",
		]);
		const copy = (await createWorktree({ repoPath: a, shortId: "44444444" }))
			.worktreePath;
		await leave(copy, ["tanstack-claude-argv-left.json"]);
		await pushRunBranch(copy, "nightshift/44444444");
		expect(existsSync(join(copy, name))).toBe(true);
		expect(existsSync(join(copy, "tanstack-claude-argv-left.json"))).toBe(
			false,
		);
		expect(await status(copy)).toBe("");
	});

	test("a folder with such a name stays", async () => {
		await mkdir(join(copyA, ".tanstack-projected-folder"));
		await writeFile(join(copyA, ".tanstack-projected-folder", "kept"), "x\n");
		await pushRunBranch(copyA, own);
		expect(existsSync(join(copyA, ".tanstack-projected-folder", "kept"))).toBe(
			true,
		);
	});
});
