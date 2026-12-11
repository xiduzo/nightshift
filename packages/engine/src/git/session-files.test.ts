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
import { systemGit } from "./git";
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
	".tanstack-projected-5f2a9c0d81b3e647",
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
			"tanstack-output-schema-v2.json",
			".tanstack-projected-notes",
		];
		await leave(copyA, near);
		await mkdir(join(copyA, "docs"));
		await leave(join(copyA, "docs"), ["tanstack-claude-argv-x.json"]);
		expect((await status(copyA)).split("\n").sort()).toEqual([
			"?? .tanstack-projected-notes",
			"?? docs/",
			"?? tanstack-claude-argv-x.txt",
			"?? tanstack-claude-run.md",
			"?? tanstack-notes.md",
			"?? tanstack-output-schema-v2.json",
		]);
	});

	test("two writers at one time name each of them once", async () => {
		await forget(a);
		const again: string = "./session-files.ts?other";
		const other: typeof import("./session-files") = await import(again);
		const { hideSessionFiles } = await import("./session-files");
		expect(other.hideSessionFiles).not.toBe(hideSessionFiles);
		await Promise.all(
			[other.hideSessionFiles, hideSessionFiles, other.hideSessionFiles].map(
				(hide) => hide(systemGit(), a),
			),
		);
		expect(sessionLines(await excludeOf(a))).toHaveLength(LEFT.length);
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
				"/.tanstack-mcp-bridge-claude-code-[0-9]*-*.json",
				"/.tanstack-output-schema-codex-[0-9]*-*.json",
				"/.tanstack-projected-[0-9a-f]*",
				"/tanstack-claude-argv-claude-code-[0-9]*-*.json",
				"/tanstack-claude-run-claude-code-[0-9]*-*.mjs",
				"/tanstack-output-schema-claude-code-[0-9]*-*.json",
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

	test("work of the project with a name close to theirs, not committed, stops it and stays", async () => {
		const names = [
			"tanstack-output-schema-v2.json",
			"tanstack-claude-run-a.mjs",
		];
		await leave(copyA, names);
		await expect(pushRunBranch(copyA, own)).rejects.toThrow(
			"changes that are not committed (tanstack-claude-run-a.mjs, tanstack-output-schema-v2.json)",
		);
		expect(there(copyA, names)).toEqual(names);
	});

	test("a file of the project with such a name, that the project committed, stays", async () => {
		const name = "tanstack-claude-run-claude-code-1795980698246-ours.mjs";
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
		await leave(copy, [LEFT[2] ?? ""]);
		await pushRunBranch(copy, "nightshift/44444444");
		expect(existsSync(join(copy, name))).toBe(true);
		expect(there(copy)).toEqual([]);
		expect(await status(copy)).toBe("");
	});

	test("a folder with such a name stays", async () => {
		await mkdir(join(copyA, ".tanstack-projected-0123456789abcdef"));
		await writeFile(
			join(copyA, ".tanstack-projected-0123456789abcdef", "kept"),
			"x\n",
		);
		await pushRunBranch(copyA, own);
		expect(
			existsSync(join(copyA, ".tanstack-projected-0123456789abcdef", "kept")),
		).toBe(true);
	});
});
