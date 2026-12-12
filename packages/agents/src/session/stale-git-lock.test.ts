import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir, uptime } from "node:os";
import { join } from "node:path";
import { now } from "@nightshift/time";
import { claudeCodeHarness } from "../harness-drivers/claude-code";
import { fakeBin } from "../testing/fixtures/bin";

const HOUR_MS = 3_600_000;
const IDENTITY = {
	GIT_AUTHOR_NAME: "Night Shift",
	GIT_AUTHOR_EMAIL: "test@example.com",
	GIT_COMMITTER_NAME: "Night Shift",
	GIT_COMMITTER_EMAIL: "test@example.com",
	GIT_CONFIG_COUNT: "1",
	GIT_CONFIG_KEY_0: "commit.gpgsign",
	GIT_CONFIG_VALUE_0: "false",
};

let dir: string;
let repo: string;
let copy: string;

async function git(cwd: string, ...args: string[]): Promise<number> {
	return Bun.spawn(["git", ...args], {
		cwd,
		stdout: "ignore",
		stderr: "ignore",
		env: { ...process.env, ...IDENTITY },
	}).exited;
}

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "nightshift-git-lock-"));
	repo = join(dir, "repo");
	copy = join(dir, "copy");
	await git(dir, "init", "-q", repo);
	await writeFile(join(repo, "work.txt"), "one\n");
	await git(repo, "add", "work.txt");
	await git(repo, "commit", "-qm", "start");
	await git(repo, "worktree", "add", "-q", copy, "-b", "run");
	await writeFile(join(copy, "work.txt"), "two\n");
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

async function lockFrom(at: number, folder: string): Promise<string> {
	const lock =
		folder === copy
			? join(repo, ".git", "worktrees", "copy", "index.lock")
			: join(repo, ".git", "index.lock");
	await writeFile(lock, "");
	await utimes(lock, at / 1_000, at / 1_000);
	return lock;
}

async function session(cwd: string): Promise<string | undefined> {
	const harness = claudeCodeHarness({
		claudeExecutable: await fakeBin(dir, "claude", "fake-claude"),
	});
	let last: string | undefined;
	for await (const event of harness.run({
		cwd,
		prompt: "Do the thing",
		model: "fake/model",
		permissionMode: "auto",
		signal: new AbortController().signal,
	})) {
		last = event.type;
	}
	return last;
}

describe("a git lock in the folder where a session starts", () => {
	test.each([
		["a run's copy", () => copy],
		["a project folder", () => repo],
	])(
		"%s: a lock from before this computer started is removed, and git works again",
		async (_name, folder) => {
			const lock = await lockFrom(now() - uptime() * 1_000 - HOUR_MS, folder());
			expect(await git(folder(), "add", "work.txt")).not.toBe(0);

			expect(await session(folder())).toBe("finished");

			expect(await Bun.file(lock).exists()).toBe(false);
			expect(await git(folder(), "add", "work.txt")).toBe(0);
		},
	);

	test("a lock that a process of this start can hold stays", async () => {
		const lock = await lockFrom(now(), copy);

		expect(await session(copy)).toBe("finished");

		expect(await Bun.file(lock).exists()).toBe(true);
	});
});
